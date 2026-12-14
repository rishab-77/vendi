import {restPublisher} from './rest.ts';
import {Prisma} from '@prisma/client';
import {canShip,type ShipMode} from '../../../../packages/shared/src/verdict.ts';
import {z} from 'zod';
import {prisma} from '../lib/prisma.ts';
import {decrypt} from '../lib/crypto.ts';
import {HttpError} from '../middleware/errorHandler.ts';
import {e2b} from '../sessions/provider.ts';
import {activityWindow} from '../sessions/preview.ts';
import {reserve,release} from '../sessions/actions.ts';
import {workspace,workspaceTools} from '../agent/workspace.ts';
import {verify,type Exec} from '../verify/verifier.ts';
import {githubClient} from './github.ts';
import {checkFiles,pushCommit} from './git.ts';

const hash=z.string().regex(/^[a-f0-9]{40}$/);
const prepared=z.object({
  rest:z.boolean().optional(),stage:z.enum(['prepared','pushed']),sha:hash,tree:hash,title:z.string(),body:z.string(),
  userId:z.string(),publisher:z.string(),mode:z.enum(['main','pr']),repo:z.string(),target:z.string(),
  verdict:z.enum(['ready','needs_dev_review'])
});
const defaults={
  async workspace(id:string,deadline:Date) {
    const box=await e2b.connect(id,activityWindow(deadline));
    return {
      exec:workspaceTools(box.client).exec,
      run:(cmd:string,envs?:Record<string,string>)=>e2b.run(box,cmd,{cwd:workspace,envs})
    };
  },
  push:pushCommit, github:githubClient,
  kill:(id:string)=>e2b.kill(id)
};
export function publishing(deps=defaults) {
  async function authorized(id:string,userId:string) {
    const s=await prisma.session.findUnique({where:{id},include:{project:true}});
    if(!s)throw new HttpError(404,'Session unavailable');
    const m=await prisma.orgMember.findUnique({where:{userId_orgId:{userId,orgId:s.project.orgId}},include:{user:{select:{email:true}}}});
    if(!m)throw new HttpError(403,'Organization membership required');
    return {s,m};
  }
  async function complete(id:string,box:string,data:{outcome:'DISCARDED'|'COMMITTED_TO_MAIN'|'PR_CREATED';prUrl?:string;commitSha?:string;errorMessage?:string|null}) {
    await prisma.session.update({where:{id},data:{...data,publishState:Prisma.DbNull,status:'STOPPING'}});
    // The lifecycle sweep retries this step if the provider is temporarily unreachable.
    try {await deps.kill(box);}catch{throw new HttpError(503,'Outcome saved. Sandbox cleanup is pending.');}
    await prisma.session.update({where:{id},data:{status:'COMPLETED',endedAt:new Date()}});
    return {status:'COMPLETED',...data};
  }
  async function discard(id:string,userId:string) {
    if(!reserve(id))throw new HttpError(409,'Session is busy');
    try {
      const {s,m}=await authorized(id,userId);
      if(s.userId!==userId&&m.role!=='ADMIN')throw new HttpError(403,'Only the owner or an admin can discard');
      const change=await prisma.session.updateMany({where:{id,status:'RUNNING'},data:{status:'STOPPING',outcome:'DISCARDED'}});
      if(!change.count||!s.sandboxId)throw new HttpError(409,'Session unavailable for discard');
      return await complete(id,s.sandboxId,{outcome:'DISCARDED'});
    }finally{release(id);}
  }
  async function publish(id:string,userId:string,mode:ShipMode) {
    if(!reserve(id))throw new HttpError(409,'Session is busy');
    let rollback=false;
    try {
      const {s,m}=await authorized(id,userId);
      const p=s.project;
      if(mode!=='pr')throw new HttpError(403,'Use the developer review queue.');
      const resume=s.status==='STOPPING' && !!s.publishState && !s.outcome;
      if(!s.sandboxId||!s.baseSha||!s.expiresAt||(!resume && s.status!=='RUNNING'))throw new HttpError(409,'Session unavailable for publishing');
      const mark={stage:'verify',userId,mode};
      if(resume) {
        const old=s.publishState as Record<string,unknown>;
        if(old.userId!==userId||old.mode!==mode)throw new HttpError(409,'Retry the pending publication with the original requester and mode');
      } else {
        const claimed=await prisma.session.updateMany({where:{id,status:'RUNNING',endedAt:null},data:{status:'STOPPING',publishState:mark}});
        if(!claimed.count)throw new HttpError(409,'Session already claimed');
      }
      const saved=prepared.safeParse(s.publishState);
      rollback=!saved.success;
      const publisher=saved.success?saved.data.publisher:p.publisherUserId;
      const admin=publisher && await prisma.orgMember.findUnique({where:{userId_orgId:{userId:publisher,orgId:p.orgId}},include:{user:{select:{encryptedGithubPat:true}}}});
      if(!admin||admin.role!=='ADMIN'||!admin.user.encryptedGithubPat)throw new HttpError(409,'An organization admin must configure publishing and a GitHub token');
      const token=decrypt(JSON.parse(admin.user.encryptedGithubPat));
      const repo=saved.success?saved.data.repo:p.githubRepoFullName;
      if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||repo.split('/').some(n=>n==='.'||n==='..'))throw new HttpError(409,'Invalid repository');
      const api=deps.github(token,repo);
      const rest=restPublisher(token,repo);
      let state=saved.success?saved.data:null;
      if(state?.stage==='prepared' && await api.head(s.branchName)===state.sha){
        state.stage='pushed';
        await prisma.session.update({where:{id},data:{publishState:state}});
      }
      if(!state || state.stage==='prepared') {
        const box=await deps.workspace(s.sandboxId,s.expiresAt);
        const base=hash.parse(s.baseSha);
        if(!state) {
          const remote=(await box.run('git remote get-url origin')).trim().replace(/\.git\/?$|\/$/,'').toLowerCase();
          if(remote!=='https://github.com/'+repo.toLowerCase())throw new HttpError(409,'Publisher repository differs from the cloned project');
          const requests=await prisma.chatMessage.findMany({where:{sessionId:id,role:'USER'},select:{content:true},orderBy:[{createdAt:'asc'},{id:'asc'}]});
          const last=await prisma.chatMessage.findFirst({where:{sessionId:id,role:'ASSISTANT'},orderBy:{createdAt:'desc'},select:{content:true}});
          const request=requests.map(x=>x.content).join('\n').slice(0,16000);
          const tree=hash.parse((await box.run('git add -A && git write-tree')).trim());
          const exec:Exec=async(cmd,cwd)=>{
            const r=await box.exec(cmd,cwd);
            if(cmd!==p.testCommand&&r.exitCode)throw new Error('Git verification failed');
            return r;
          };
          const report=await verify({exec,cwd:workspace,baseSha:base,request,allowedFilePatterns:p.allowedFilePatterns,testCmd:p.testCommand??undefined});
          await prisma.session.update({where:{id},data:{verdict:{...report}}});
          const decision=canShip(report.verdict,mode,m.role);
          if (decision.ok === false) throw new HttpError(403,decision.reason);
          const files=(await box.run('git diff --cached --no-renames --name-only -z '+base)).split('\0').filter(Boolean);
          checkFiles(files,p.allowedFilePatterns);
          if((await box.run('git add -A && git write-tree')).trim()!==tree)throw new HttpError(409,'Files changed during review. Retry publishing.');
          const title=(last?.content||report.summary).replace(/[\x00-\x1F\x7F<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,71)||'Update project';
          const email=m.user.email.replace(/[\s<>\x00-\x1F]/g,'');
          const msg=title+'\n\nCo-authored-by: Vendi requester <'+email+'>';
          const useRest=!!process.env.VERCEL && deps===defaults;
          const sha=useRest?hash.parse(await rest.prepare(box.run,base,tree,p.allowedFilePatterns,msg)):hash.parse((await box.run('printf "%s\\n" "$VENDI_MESSAGE" | git -c user.name="Vendi Bot" -c user.email=bot@vendi.local commit-tree '+tree+' -p '+base,{VENDI_MESSAGE:msg})).trim());
          const body=[report.summary,'Verdict: '+report.verdict,...report.risks.map(r=>'- '+r),'Requested by '+email+' ('+m.role+').','Vendi session '+id].join('\n\n');
          state=prepared.parse({rest:useRest,stage:'prepared',repo,target:p.defaultBranch,sha,tree,title,body,userId,publisher,mode,verdict:report.verdict});
          await prisma.session.update({where:{id},data:{publishState:state}});
        }
        rollback=false;
        try {
          if(state.rest)await rest.push(s.branchName,state.sha);
          else {
            const pack=await box.run("set -o pipefail; printf '%s\\n' "+state.sha+" ^"+base+" | git pack-objects --stdout --revs | head -c 16777217 | base64 -w0");
            if(Buffer.byteLength(pack.trim(),'base64')>16777216)throw new HttpError(413,'Publication exceeds the 16 MiB pack limit');
            await deps.push({repo,patterns:p.allowedFilePatterns,base,sha:state.sha,tree:state.tree,branch:s.branchName,token,pack:Buffer.from(pack,'base64')});
          }
        }catch(err){
          // An interrupted push may already be visible on GitHub.
          const found=await api.head(s.branchName);
          if(found!==state.sha){rollback=true;throw err;}
        }
        rollback=false;
        state.stage='pushed';
        await prisma.session.update({where:{id},data:{publishState:state}});
      }
      rollback=false;
      const pr=await api.pull(s.branchName,state.target,state.title,state.body);
      return await complete(id,s.sandboxId,{outcome:'PR_CREATED',prUrl:pr.url,commitSha:state.sha,errorMessage:null});
    }catch(e){
      if(rollback)await prisma.session.updateMany({where:{id,status:'STOPPING',outcome:null},data:{status:'RUNNING',publishState:Prisma.DbNull}});
      if(e instanceof HttpError)throw e;
      if (e instanceof Error) {
        const upstream = e as Error & {status?: number; code?: string};
        console.error('[publish failed]', {name: upstream.name, status: upstream.status, code: upstream.code});
        if(upstream.status===401)throw new HttpError(502,'GitHub rejected the publisher token. Save a valid token in Settings.');
        if(upstream.status===404)throw new HttpError(502,'GitHub could not access the repository or revision. Check repository access in the publisher token.');
        if(upstream.status===422)throw new HttpError(502,'GitHub rejected the branch or commit. Check repository rules and the session branch.');
        if (upstream.status === 403) throw new HttpError(502, 'GitHub denied access. Check the configured publisher token’s repository and pull request permissions, then retry the same session and mode.');
      }
      throw new HttpError(502,'Could not finish publication. Retry using the same session and mode.');
    }finally{release(id);}
  }
  return {publish,discard};
}
