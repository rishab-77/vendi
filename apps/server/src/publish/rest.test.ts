import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {uploadTree} from './rest.ts';

test('publish only the reviewed heading and reject mismatched or unauthorized files',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'vendi-rest-'));
  const git=(...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const run=async(cmd:string)=>execFileSync('sh',['-c',cmd.replace(' | base64 -w0','')],{cwd}).toString('base64');
  try{
    git('init','-q');await writeFile(join(cwd,'index.html'),'Before');git('add','.');
    const base=git('write-tree');
    await writeFile(join(cwd,'index.html'),'Welcome to Vendi');git('add','.');
    const tree=git('write-tree'),sha=git('rev-parse',tree+':index.html');
    const upload=async(data:string)=>{
      assert.equal(Buffer.from(data,'base64').toString(),'Welcome to Vendi');
      return sha;
    };
    await uploadTree(run,base,tree,['index.html'],upload,async entries=>{
      assert.deepEqual(entries,[{path:'index.html',sha,mode:'100644',type:'blob'}]);
      return tree;
    });
    await assert.rejects(uploadTree(run,base,tree,['index.html'],upload,async()=>base),{status:409});
    await assert.rejects(uploadTree(run,base,tree,['README.md'],upload,async()=>tree),{status:403});
  }finally{await rm(cwd,{recursive:true,force:true})}
});
