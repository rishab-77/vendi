import {configured,reviewerToken} from './reviewerApp.ts';
import {canMerge} from '../publish/reviewPolicy.ts';
import {Router} from 'express';
import {Octokit} from '@octokit/rest';
import {z} from 'zod';
import {prisma} from '../lib/prisma.ts';
import {decrypt} from '../lib/crypto.ts';
import {requireAuth} from '../middleware/requireAuth.ts';
import {requireOrg} from '../middleware/requireOrg.ts';
import {HttpError} from '../middleware/errorHandler.ts';

export const reviews=Router({mergeParams:true});
reviews.use(requireAuth,requireOrg('ADMIN'));
reviews.get('/',async (_,res)=>{
  res.json(await prisma.session.findMany({
    where:{project:{orgId:res.locals.orgId},prUrl:{not:null}},
    select:{id:true,startedAt:true,prUrl:true,outcome:true,user:{select:{email:true}},project:{select:{name:true}}},
    orderBy:{startedAt:'desc'}
  }));
});
reviews.route('/:id').get(handle).post(handle);
async function handle(req:import('express').Request,res:import('express').Response){
  const userId=res.locals.user.id;
  const s=await prisma.session.findFirst({where:{id:String(req.params.id),project:{orgId:res.locals.orgId}},include:{project:true}});
  if(!s?.prUrl)throw new HttpError(404,'Request unavailable');
  const account=await prisma.user.findUniqueOrThrow({where:{id:userId}});
  const useApp=configured();
  const auth=useApp ? reviewerToken(req,res.locals.sessionId,account.githubId)
    : account.encryptedGithubPat ? decrypt(JSON.parse(account.encryptedGithubPat)) : undefined;
  if(!auth){
    if(useApp)throw new HttpError(428,'Connect GitHub to review as your signed-in account.');
    throw new HttpError(409,'GitHub App reviews need setup by the Vendi administrator. You can still review on GitHub.');
  }
  const api=new Octokit({auth,log:{debug(){},info(){},warn(){},error(){}}});
  const [owner,repo]=s.project.githubRepoFullName.split('/');
  const pull_number=Number(s.prUrl.split('/').pop());
  const key={owner,repo,pull_number};
  if(s.prUrl!=='https://github.com/'+owner+'/'+repo+'/pull/'+pull_number)throw new HttpError(409,'Repository changed.');
  try{
    const {data:p}=await api.pulls.get(key);
    const sha=p.head.sha;
    if(p.base.ref!=='main'||p.head.ref!==s.branchName||p.head.repo?.full_name!==p.base.repo.full_name)
      throw new HttpError(409,'Unexpected source or target branch. Review on GitHub.');
    const [{data:me},files,votes,{data:runs}]=await Promise.all([
      api.users.getAuthenticated(),api.paginate(api.pulls.listFiles,key),api.paginate(api.pulls.listReviews,key),
      api.actions.listWorkflowRunsForRepo({owner,repo,head_sha:sha,event:'pull_request',per_page:100})
    ]);
    if(account.githubId && account.githubId!==String(me.id))throw new HttpError(403,'Reviewer identity does not match your Vendi account.');
    // GitHub can drop PR associations after merge. Historical results are display-only.
    const candidates=runs.workflow_runs.filter(r=>r.path==='.github/workflows/vendi-quality.yml'&&r.head_branch===p.head.ref);
    const run=candidates.find(r=>r.pull_requests?.some(q=>q.number===pull_number)) ??
      (p.merged ? candidates.find(r=>r.head_sha===sha&&!r.pull_requests?.length) : undefined);
    const quality=run?.status==='completed'?run.conclusion:!run&&p.merged?'unavailable':'pending';
    const vote=votes.filter(v=>v.user?.id===me.id&&['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(v.state)).at(-1);
    const approved=vote?.state==='APPROVED'&&vote.commit_id===sha;
    const eligible=p.state==='open'&&!p.draft&&s.userId!==userId&&p.user?.id!==me.id;
    if(req.method==='GET'){
      res.json({title:p.title,branch:p.head.ref,author:p.user?.login,mergedBy:p.merged_by?.login,mergedAt:p.merged_at,additions:p.additions,deletions:p.deletions,sha,quality,approved,eligible,status:p.merged?'merged':p.state,check:run?.html_url,files:files.map(f=>({name:f.filename,patch:f.patch}))});
      return;
    }
    const body=z.object({sha:z.string(),action:z.enum(['approve','changes','merge']),note:z.string().trim().max(5000)}).parse(req.body);
    if(!eligible||sha!==body.sha)throw new HttpError(409,'Refresh the request. A different developer must review the current revision.');
    if(body.action==='merge'){
        if(!canMerge(eligible,sha,body.sha,approved,quality))throw new HttpError(409,'Approval and a passing SonarQube run are required.');
      const result=await api.pulls.merge({...key,sha});
      if(!result.data.merged)throw new HttpError(409,'GitHub blocked this merge.');
      await prisma.session.update({where:{id:s.id},data:{outcome:'COMMITTED_TO_MAIN',commitSha:result.data.sha}});
    }else{
      if(body.action==='changes'&&!body.note)throw new HttpError(400,'Explain what should change.');
      await api.pulls.createReview({...key,commit_id:sha,event:body.action==='approve'?'APPROVE':'REQUEST_CHANGES',body:body.note||'Reviewed in Vendi'});
    }
    res.sendStatus(204);
  }catch(e){
    if(e instanceof HttpError || e instanceof z.ZodError)throw e;
    const status=(e as {status?:number})?.status;
    if(useApp && status===401)throw new HttpError(428,'Your GitHub authorization expired. Reconnect to continue.');
    if(useApp && (status===403||status===404))throw new HttpError(403,'Check that the repository owner installed the Vendi GitHub App on this repository and granted you access.');
    throw new HttpError(502,'GitHub could not complete this action. Refresh and check permissions and branch rules.');
  }
}
