import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
test('publish authorization, exclusive claim, retry, sensitive files, merge fallback and discard',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  Object.assign(process.env,{DATABASE_URL:process.env.TEST_DATABASE_URL,ENCRYPTION_KEY:'aa'.repeat(32),SESSION_SECRET:'bb'.repeat(32)});
  const {prisma}=await import('../lib/prisma.ts');
  const {encrypt}=await import('../lib/crypto.ts');
  const {publishing}=await import('./service.ts');
  const secret='github_pat_TEST_ONLY';
  const admin=await prisma.user.create({data:{email:randomUUID()+'@example.test',encryptedGithubPat:JSON.stringify(encrypt(secret))}});
  const member=await prisma.user.create({data:{email:randomUUID()+'@example.test'}});
  const org=await prisma.organization.create({data:{name:'Publish',slug:randomUUID(),members:{create:[{userId:admin.id,role:'ADMIN'},{userId:member.id}]}}});
  const project=await prisma.project.create({data:{orgId:org.id,name:'Demo',publisherUserId:admin.id,githubRepoFullName:'test/demo',githubRepoUrl:'https://github.com/test/demo',allowedFilePatterns:['**'],testCommand:'npm test'}});
  const base='a'.repeat(40),tree='b'.repeat(40),sha='c'.repeat(40);
  const start=()=>prisma.session.create({data:{projectId:project.id,userId:admin.id,branchName:'vendi/session-'+randomUUID(),sandboxId:randomUUID(),status:'RUNNING',expiresAt:new Date(Date.now()+3600000),baseSha:base}});
  let matches=false,fail=false,denyPull=false,filename='index.html',pushes=0,kills=0;
  const service=publishing({
    workspace:async()=>({
      run:async(cmd)=>{
        if(cmd.includes('get-url'))return project.githubRepoUrl;
        if(cmd.includes('write-tree'))return tree;
        if(cmd.includes('name-only'))return filename+'\0';
        if(cmd.includes('commit-tree'))return sha;
        return 'YWJj';
      },
      exec:async(cmd)=>({exitCode:0,stdout:cmd.includes('name-only')?filename:'fixture'})
    }),
    critic:()=>async()=>({matchesRequest:matches,summary:'Reviewed',risks:[]}),
    push:async p=>{assert.equal(p.token,secret);pushes++;if(fail)throw new Error(secret);},
    github:()=>({head:async()=>null,pull:async()=>{if(denyPull)throw new Error(secret);return {number:1,url:'https://github.com/test/demo/pull/1'};},merge:async()=>null}),
    kill:async()=>{kills++;}
  });
  const log:string[]=[];
  const original=console.error;
  console.error=(...args)=>log.push(args.join(' '));
  try {
    const one=await start();
    await assert.rejects(service.publish(one.id,member.id,'main'),{status:403});
    await assert.rejects(service.publish(one.id,admin.id,'main'),{status:403});
    assert.equal((await prisma.session.findUniqueOrThrow({where:{id:one.id}})).status,'RUNNING');
    const both=await Promise.allSettled([service.publish(one.id,member.id,'pr'),service.publish(one.id,member.id,'pr')]);
    assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
    assert.ok(both.some(r=>r.status==='rejected'&&r.reason.status===409));
    assert.doesNotMatch(JSON.stringify(both),new RegExp(secret));
    matches=true;
    const two=await start();
    fail=true;
    await assert.rejects(service.publish(two.id,admin.id,'main'),(e:Error)=>!e.message.includes(secret));
    assert.equal((await prisma.session.findUniqueOrThrow({where:{id:two.id}})).status,'RUNNING');
    fail=false;denyPull=true;
    await assert.rejects(service.publish(two.id,admin.id,'main'),{status:502});
    const afterPush=pushes;
    denyPull=false;
    const fallback=await service.publish(two.id,admin.id,'main');
    assert.equal(fallback.outcome,'PR_CREATED');
    assert.equal(fallback.errorMessage,'Merge blocked by repository rules');
    assert.equal(pushes,afterPush);
    const three=await start();
    filename='.env.local';
    await assert.rejects(service.publish(three.id,admin.id,'pr'),{status:403});
    await assert.rejects(service.discard(three.id,member.id),{status:403});
    assert.equal((await service.discard(three.id,admin.id)).outcome,'DISCARDED');
    assert.equal(kills,3);assert.equal(pushes,afterPush);
    assert.doesNotMatch(log.join('\n'),new RegExp(secret));
  }finally{
    console.error=original;
    await prisma.session.deleteMany({where:{projectId:project.id}});await prisma.organization.delete({where:{id:org.id}});
    await prisma.user.deleteMany({where:{id:{in:[admin.id,member.id]}}});await prisma.$disconnect();
  }
});
