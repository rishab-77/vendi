import { CommandExitError, type Sandbox } from '../lib/e2b.ts';
import { randomUUID } from 'node:crypto';
import type { Exec } from '../verify/verifier.ts';
import type { ToolIO } from './tools.ts';

export const workspace='/home/user/project';
// Traverse each directory by descriptor. Never follow a repository link.
// The file API transfers payloads through a temporary file outside the checkout.
const transfer = `python3 -I - <<'PY'
import os, stat, secrets
p=os.environ["TOOL_PATH"].split("/")
mode=os.environ["TOOL_MODE"]
flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
parent=os.open("/home/user/project",flags)
for part in p[:-1]:
    if mode=="write":
        try: os.mkdir(part,dir_fd=parent)
        except FileExistsError: pass
    child=os.open(part,flags,dir_fd=parent)
    os.close(parent)
    parent=child
name=p[-1]
stage=os.environ["TOOL_STAGE"]
if mode=="read":
    f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=parent)
    s=os.fstat(f)
    if not stat.S_ISREG(s.st_mode) or s.st_nlink!=1 or s.st_size>128000: raise ValueError("unsupported file")
    with os.fdopen(f,"rb") as src,open(stage,"xb") as dst: dst.write(src.read(128001))
else:
    perm=0o644
    try:
        s=os.stat(name,dir_fd=parent,follow_symlinks=False)
        if not stat.S_ISREG(s.st_mode) or s.st_nlink!=1: raise ValueError("unsupported file")
        perm=s.st_mode & 0o777
    except FileNotFoundError: pass
    tmp=".vendi-"+secrets.token_hex(16)
    fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,perm,dir_fd=parent)
    try:
        with os.fdopen(fd,"wb") as dst,open(stage,"rb") as src: dst.write(src.read(128000))
        os.replace(tmp,name,src_dir_fd=parent,dst_dir_fd=parent)
    finally:
        try: os.unlink(tmp,dir_fd=parent)
        except FileNotFoundError: pass
PY`;
export function workspaceTools(box: Sandbox) {
  const opts={cwd:workspace,user:'user',timeoutMs:120000};
  const exec:Exec=async(cmd,cwd)=>{
    try { return await box.commands.run(cmd,{...opts,cwd}); }
    catch(e) { if(e instanceof CommandExitError) return {exitCode:e.exitCode,stdout:e.stdout+'\n'+e.stderr}; throw e; }
  };
  async function file(path:string,content?:string) {
    const stage='/tmp/vendi-transfer-'+randomUUID();
    try {
      if(content!==undefined) await box.files.write(stage,content,{user:'user'});
      await box.commands.run(transfer,{...opts,envs:{TOOL_PATH:path,TOOL_STAGE:stage,TOOL_MODE:content===undefined?'read':'write'}});
      return content===undefined?await box.files.read(stage,{user:'user'}):'';
    } finally {await box.files.remove(stage,{user:'user'}).catch(()=>{});}
  }
  const io:ToolIO={
    list:async()=>(await box.commands.run('git ls-files -co --exclude-standard -z',{...opts})).stdout.split('\0').filter(Boolean),
    read:p=>file(p),write:async(p,s)=>{await file(p,s);},
    command:async cmd=>{const r=await exec(cmd,workspace);return 'Exit '+r.exitCode+'\n'+r.stdout.slice(-4000);}
  };
  return {io,exec};
}
