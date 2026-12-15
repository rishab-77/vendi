import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import type {Request} from 'express';

test('review authorization binds the GitHub App grant to this user and session',async t=>{
  Object.assign(process.env,{DATABASE_URL:'postgresql://localhost/test',ENCRYPTION_KEY:'0'.repeat(64),
    SESSION_SECRET:'x'.repeat(32),GITHUB_APP_CLIENT_ID:'review-app',GITHUB_APP_CLIENT_SECRET:'secret'});
  const {app}=await import('../app.ts');
  const {prisma}=await import('../lib/prisma.ts');
  const {reviewerToken}=await import('./reviewerApp.ts');
  const {getSessionId}=await import('../middleware/requireAuth.ts');
  // Prisma delegates use proxies. Swap only the methods used by this isolated HTTP test.
  const stub=(delegate:object,key:string,value:object)=>{
    const original=Reflect.get(delegate,key);
    Reflect.set(delegate,key,async()=>value);
    t.after(()=>{Reflect.set(delegate,key,original)});
  };
  stub(prisma.authSession,'findUnique',{user:{id:'u'},expiresAt:new Date(Date.now()+100000)});
  stub(prisma.user,'findUniqueOrThrow',{githubId:'42'});
  stub(prisma.orgMember,'findUnique',{role:'ADMIN'});
  stub(prisma.session,'findFirst',{id:'4',userId:'author',project:{githubRepoFullName:'a/b'},branchName:'edit',prUrl:'https://github.com/a/b/pull/4'});
  let merged=false,approved=false,associated=true;
  Reflect.set(prisma.session,'update',async()=>{merged=true});
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>{server.close()});
  await once(server,'listening');
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const local=fetch, session='b'.repeat(64);
  const get=(path:string,extra='')=>local(base+path,{redirect:'manual',headers:{cookie:'vendi_session='+session+'; '+extra}});
  assert.equal((await get('/orgs/team/reviews/4')).status,428);
  const start=await get('/auth/reviewer/start');
  const params=new URL(start.headers.get('location')!).searchParams;
  assert.equal(params.get('client_id'),'review-app');
  const state=start.headers.get('set-cookie')!.split(';')[0];
  let id=7, calls=0;
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    calls++;
    if(url.endsWith('/access_token')){
      const verifier=(init.body as URLSearchParams).get('code_verifier')!;
      assert.equal(createHash('sha256').update(verifier).digest('base64url'),params.get('code_challenge'));
      return Response.json({access_token:'ghu_example',expires_in:28800});
    }
    assert.match(new Headers(init.headers).get('authorization')!,/ghu_example$/);
    const path=new URL(url).pathname;
    if(path==='/user')return Response.json({id});
    if(path.endsWith('/files'))return Response.json([{filename:'index.html',patch:'+Hello'}]);
    if(path.endsWith('/reviews')){
      if(init.method==='POST'){
        const review=JSON.parse(String(init.body));
        approved=review.event==='APPROVE' && review.commit_id==='abc';
        return Response.json({});
      }
      return Response.json(approved?[{state:'APPROVED',user:{id},commit_id:'abc'}]:[]);
    }
    if(path.endsWith('/actions/runs'))return Response.json({workflow_runs:[{
      path:'.github/workflows/vendi-quality.yml',head_branch:'edit',head_sha:'abc',pull_requests:associated?[{number:4}]:[],
      status:'completed',conclusion:'success'
    }]});
    if(path.endsWith('/merge'))return Response.json({merged:JSON.parse(String(init.body)).sha==='abc',sha:'merged'});
    const repo={full_name:'a/b'};
    return Response.json({head:{ref:'edit',sha:'abc',repo},base:{ref:'main',repo},user:{id:8},merged,state:merged?'closed':'open'});
  });
  const callback='/auth/reviewer/callback?code=test&state=';
  assert.match((await get(callback+'bad',state)).headers.get('location')!,/review=retry/);
  assert.equal(calls,0);
  const complete=()=>get(callback+params.get('state'),state);
  assert.match((await complete()).headers.get('location')!,/review=account/);
  id=42;
  const response=await complete();
  assert.match(response.headers.get('location')!,/review=connected/);
  const grant=response.headers.getSetCookie().find(x=>x.startsWith('__Host-vendi_review='))!;
  assert.match(grant,/HttpOnly/);
  assert.match(grant,/Secure/);
  assert.ok(!grant.includes('ghu_example'));
  const req={headers:{cookie:grant.split(';')[0]}} as Request;
  assert.equal(reviewerToken(req,getSessionId(session),'42'),'ghu_example');
  assert.equal(reviewerToken(req,'other','42'),undefined);
  assert.equal(reviewerToken(req,getSessionId(session),'7'),undefined);
  const act=async(action:string,sha='abc')=>(await local(base+'/orgs/team/reviews/4',{
    method:'POST',headers:{cookie:'vendi_session='+session+'; '+req.headers.cookie,'Content-Type':'application/json'},
    body:JSON.stringify({action,sha,note:''})
  })).status;
  assert.equal(await act('merge'),409);
  assert.equal(await act('approve','old'),409);
  assert.equal(await act('approve'),204);
  associated=false;
  assert.equal(await act('merge'),409);
  associated=true;
  assert.equal(await act('merge'),204);
  assert.ok(merged);
  associated=false;
  const historical=await (await get('/orgs/team/reviews/4',req.headers.cookie)).json();
  assert.equal(historical.status,'merged');
  assert.equal(historical.quality,'success');
  assert.equal(historical.eligible,false);
  t.mock.method(Date,'now',()=>Number.MAX_SAFE_INTEGER);
  assert.equal(reviewerToken(req,getSessionId(session),'42'),undefined);
});
