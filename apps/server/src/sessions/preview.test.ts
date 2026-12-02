import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {activityWindow,excludeRuntimeEnv,hostError,probePreview} from './preview.ts';
test('activity is initially 30 minutes, extends on use, and ends at the hard deadline',()=>{
  const min=60000, deadline=new Date(45*min);
  assert.equal(activityWindow(deadline,0),30*min);
  assert.equal(activityWindow(deadline,20*min),25*min);
  assert.throws(()=>activityWindow(deadline,46*min));
});
test('external probe rejects non-200 and a 200 block page',async()=>{
  for(const response of [new Response('',{status:403}),new Response('Blocked request')])
    await assert.rejects(probePreview('https://example.test',async()=>response),{message:hostError});
  await probePreview('https://example.test',async()=>new Response('Hello'));
});
test('git add -A omits runtime .env even when the fixture has no gitignore',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'env-check-'));
  const git=(...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8'});
  try {
    git('init','-q');execFileSync('sh',['-ec',excludeRuntimeEnv],{cwd});
    await writeFile(join(cwd,'.env'),'TEST=only');await writeFile(join(cwd,'index.html'),'hi');
    git('add','-A');assert.deepEqual(git('diff','--cached','--name-only').trim(), 'index.html');
    git('add','-f','.env');
    assert.throws(()=>execFileSync('sh',['-ec',excludeRuntimeEnv],{cwd}));
  }finally{await rm(cwd,{recursive:true,force:true});}
});
