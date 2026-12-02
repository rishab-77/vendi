import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HttpError} from '../middleware/errorHandler.ts';
import {SENSITIVE,globToRegExp} from '../verify/verifier.ts';
const runFile=promisify(execFile);
export function checkFiles(files:string[],patterns:string[]) {
  if(!files.length) throw new HttpError(409,'No commits between the session and the target.');
  const allowed=patterns.map(globToRegExp);
  if(files.some(f=>SENSITIVE.test(f))) throw new HttpError(403,'Sensitive files cannot be published.');
  if(files.some(f=>!allowed.some(p=>p.test(f)))) throw new HttpError(403,'Files outside the project scope cannot be published.');
}
export interface PushInput {
  repo:string; base:string; sha:string; tree:string; branch:string; pack:Buffer; patterns:string[]; token:string;
}
// Never expose the admin PAT to the app, its watcher, its git hooks, or git
// configuration in the sandbox. Push the identical sandbox commit from a bare repo.
export async function pushCommit(p:PushInput) {
  if(!/^[\w.-]+\/[\w.-]+$/.test(p.repo)||![p.sha,p.tree,p.base].every(s=>/^[a-f0-9]{40}$/.test(s))||
    !/^vendi\/session-[\w-]+$/.test(p.branch)) throw new HttpError(409,'Invalid publication target');
  return transferVerifiedCommit(p,'https://github.com/'+p.repo+'.git');
}
// The application constructs the destination above. Transport tests use a local bare remote.
export async function transferVerifiedCommit(p:PushInput,url:string) {
  const dir=await mkdtemp(join(tmpdir(),'vendi-publish-'));
  const clean={PATH:process.env.PATH,HOME:dir,GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0'};
  const git=async(args:string[],env:Record<string,string|undefined>=clean)=>
    (await runFile('git',args,{cwd:dir,env,timeout:120000,maxBuffer:4*1024*1024})).stdout;
  try {
    await git(['init','--bare','.']);
    await git(['fetch','--depth=1','--no-tags',url,p.base]);
    const packPath=join(dir,'transfer.pack');
    await writeFile(packPath,p.pack);
    await git(['index-pack','--strict',packPath]);
    // index-pack with an explicit pack path leaves the files next to that path.
    const {rename}=await import('node:fs/promises');
    const digest=p.pack.subarray(-20).toString('hex');
    for(const ext of ['pack','idx'])await rename(join(dir,'transfer.'+ext),join(dir,'objects/pack/pack-'+digest+'.'+ext));
    const parents=(await git(['show','-s','--format=%P:%T',p.sha])).trim();
    if(parents!==p.base+':'+p.tree)throw new HttpError(409,'Commit differs from verified snapshot');
    const names=await git(['diff','--no-renames','--name-only','-z',p.base,p.sha]);
    checkFiles(names.split('\0').filter(Boolean),p.patterns);
    const ask=join(dir,'askpass');
    await writeFile(ask,'#!/bin/sh\ncase "$1" in *Username*) echo x-access-token;; *) printf "%s\\n" "$VENDI_PUSH_TOKEN";; esac\n',{mode:0o700});
    await git(['-c','credential.helper=','push',url,p.sha+':refs/heads/'+p.branch],{...clean,GIT_ASKPASS:ask,VENDI_PUSH_TOKEN:p.token});
  } catch(e) {
    if(e instanceof HttpError)throw e;
    throw new HttpError(502,'Push failed. Check the publisher token and branch permissions.');
  } finally {await rm(dir,{recursive:true,force:true});}
}
