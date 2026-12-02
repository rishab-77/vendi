import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {transferVerifiedCommit} from './git.ts';

test('transfer exact verified commit into a real bare remote and leave its default branch intact',async()=>{
  const root=await mkdtemp(join(tmpdir(),'vendi-remote-'));
  const repo=join(root,'source'), remote=join(root,'remote');
  const git=(...args:string[])=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  try {
    await mkdir(repo);git('init','-q','-b','main');git('config','user.name','Fixture');git('config','user.email','fixture@example.test');
    await writeFile(join(repo,'index.html'),'Before');git('add','.');git('commit','-qm','Base');
    const base=git('rev-parse','HEAD');
    git('clone','-q','--bare',repo,remote);
    await writeFile(join(repo,'index.html'),'After');git('commit','-qam','Edit');
    const sha=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}'),branch='vendi/session-test';
    const pack=execFileSync('git',['pack-objects','--stdout','--revs'],{cwd:repo,input:sha+'\n^'+base+'\n'});
    const input={repo:'example/fixture',sha,tree,base,branch,pack,token:'github_pat_fixture',patterns:['index.html']};
    await transferVerifiedCommit(input,remote);
    assert.equal(git('--git-dir='+remote,'rev-parse',branch),sha);
    assert.equal(git('--git-dir='+remote,'rev-parse','main'),base);
    assert.ok(!(await readFile(join(remote,'config'),'utf8')).includes(input.token));
    await assert.rejects(transferVerifiedCommit({...input,tree:base},remote),{status:409});
  }finally{await rm(root,{recursive:true,force:true});}
});
