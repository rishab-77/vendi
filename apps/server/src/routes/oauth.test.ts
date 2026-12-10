import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

Object.assign(process.env,{DATABASE_URL:'postgresql://localhost/test',ENCRYPTION_KEY:'0'.repeat(64),
  SESSION_SECRET:'x'.repeat(32),GITHUB_ALLOWED_IDS:'42',GITHUB_CLIENT_ID:'test',GITHUB_CLIENT_SECRET:'test'});
const {validState,identity}=await import('./oauth.ts');

test('OAuth state must match the browser and expire after ten minutes',()=>{
  const now=Date.now(),saved='a'.repeat(64)+'.'+now;
  const state=createHash('sha256').update(saved).digest('base64url');
  assert.ok(validState(saved,state,now));
  assert.ok(!validState(saved,state,now+600000));
  assert.ok(!validState('b'+saved.slice(1),state,now));
  assert.ok(!validState('',undefined,now));
});

test('OAuth requires an allowed numeric ID and verified primary email',async t=>{
  let id=42,verified=true;
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(url.endsWith('/access_token')){
      assert.equal((init.body as URLSearchParams).get('code_verifier'),'proof');
      return Response.json({access_token:'test'});
    }
    return Response.json(url.endsWith('/emails')?[{email:'Me@example.org',primary:true,verified}]:{id});
  });
  const login=()=>identity('code','proof');
  assert.deepEqual(await login(),{githubId:'42',email:'me@example.org'});
  verified=false;
  await assert.rejects(login());
  id=43;
  assert.equal(await login(),null);
});
