import {Octokit} from '@octokit/rest';
import {HttpError} from '../middleware/errorHandler.ts';
import {checkFiles} from './git.ts';

type Run=(cmd:string)=>Promise<string>;
type Entry={path:string;mode:'100644'|'100755';type:'blob';sha:string|null};

export async function uploadTree(run:Run,base:string,tree:string,patterns:string[],
  upload:(content:string)=>Promise<string>,create:(entries:Entry[])=>Promise<string>){
  if(![base,tree].every(s=>/^[a-f0-9]{40}$/.test(s)))throw new HttpError(409,'Invalid snapshot');
  const raw=await run('git diff --raw --no-abbrev --no-renames -z '+base+' '+tree+' | base64 -w0');
  const fields=Buffer.from(raw,'base64').toString().split('\0');
  const invalid=()=>new HttpError(409,'Could not verify the selected files. Only regular files can be published.');
  if(fields.pop()!==''||fields.length%2)throw invalid();
  const entries:Entry[]=[];
  for(let i=0;i<fields.length;i+=2){
    const match=/^:(?:000000|100644|100755) (000000|100644|100755) [a-f0-9]{40} ([a-f0-9]{40}) ([AMD])$/.exec(fields[i]);
    const path=fields[i+1];
    if(!match||path.split('/').some(p=>!p||p==='.'||p==='..'||p.toLowerCase()==='.git'))throw invalid();
    entries.push({path,mode:match[1]==='100755'?'100755':'100644',type:'blob',sha:match[3]==='D'?null:match[2]});
  }
  checkFiles(entries.map(e=>e.path),patterns);
  let remaining=16*1024*1024;
  for(const entry of entries){
    if(!entry.sha)continue;
    const data=(await run('git cat-file blob '+entry.sha+' | head -c '+(remaining+1)+' | base64 -w0')).trim();
    remaining-=Buffer.byteLength(data,'base64');
    if(remaining<0)throw new HttpError(413,'Changes exceed the 16 MiB publication limit.');
    if(await upload(data)!==entry.sha)throw invalid();
  }
  if(await create(entries)!==tree)throw new HttpError(409,'GitHub snapshot differs from the reviewed files. Retry after checking the preview.');
}

export function restPublisher(token:string,repoName:string){
  const [owner,repo]=repoName.split('/');
  const git=new Octokit({auth:token,log:{debug(){},info(){},warn(){},error(){}}}).git;
  const target={owner,repo};
  return {
    async prepare(run:Run,base:string,tree:string,patterns:string[],message:string){
      const parent=(await git.getCommit({...target,commit_sha:base})).data;
      await uploadTree(run,base,tree,patterns,
        async content=>(await git.createBlob({...target,content,encoding:'base64'})).data.sha,
        async entries=>(await git.createTree({...target,base_tree:parent.tree.sha,tree:entries})).data.sha);
      return (await git.createCommit({...target,message,tree,parents:[base]})).data.sha;
    },
    async push(branch:string,sha:string){
      if(!/^vendi\/session-[\w-]+$/.test(branch))throw new HttpError(409,'Invalid session branch');
      await git.createRef({...target,ref:'refs/heads/'+branch,sha});
    }
  };
}
