import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {AddressInfo} from 'node:net';
test('chat routes protect private fields, enforce membership, cursor, overlap and limits',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  Object.assign(process.env,{DATABASE_URL:process.env.TEST_DATABASE_URL,NODE_ENV:'test',ENCRYPTION_KEY:'11'.repeat(32),SESSION_SECRET:'22'.repeat(32),MAX_TOKENS_PER_SESSION:'40',GEMINI_API_KEY:'fixture-only'});
  const {app}=await import('../app.ts');
  const {prisma}=await import('../lib/prisma.ts');
  const {e2b}=await import('../sessions/provider.ts');
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>release=resolve);
  t.mock.method(e2b,'extend',async()=>{});
  t.mock.method(e2b,'connect',async()=>{await wait;throw new Error('private diagnostic');});
  const server=app.listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  const root='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  async function login(){
    const r=await fetch(root+'/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test'})});
    return {cookie:r.headers.get('set-cookie')!.split(';')[0],id:(await r.json()).id};
  }
  const owner=await login(),guest=await login();
  const org=await prisma.organization.create({data:{slug:randomUUID(),name:'Demo',members:{create:{userId:owner.id}}}});
  const project=await prisma.project.create({data:{orgId:org.id,name:'Test',githubRepoUrl:'https://github.com/test/test',githubRepoFullName:'test/test'}});
  const s=await prisma.session.create({data:{projectId:project.id,userId:owner.id,status:'RUNNING',expiresAt:new Date(Date.now()+600000),sandboxId:'fake',baseSha:'a'.repeat(40),branchName:'test'}});
  const url=root+'/sessions/'+s.id;
  const send=(body:string)=>fetch(url+'/messages',{method:'POST',headers:{cookie:owner.cookie,'content-type':'application/json'},body:JSON.stringify({content:body})});
  const get=(path:string,cookie=owner.cookie)=>fetch(url+path,{headers:{cookie}});
  try {
    const saved=await prisma.chatMessage.create({data:{sessionId:s.id,role:'ASSISTANT',content:'Friendly',rawContent:'private diagnostic',metadata:{private:'private diagnostic'}}});
    assert.equal((await get('/messages',guest.cookie)).status,403);
    for(const path of ['', '/preview']){
      const denied=await get(path,guest.cookie);
      assert.equal(denied.status,403);
      assert.doesNotMatch(await denied.text(),/previewUrl|e2b\.app/);
    }
    const [visible]=await (await get('/messages')).json();
    assert.deepEqual(Object.keys(visible).sort(),['content','createdAt','id','role']);
    assert.deepEqual(await (await get('/messages?after='+saved.id)).json(),[]);
    assert.equal((await send('x'.repeat(4001))).status,400);
    assert.equal((await send(JSON.stringify({kind:'text',from:'Hello',to:'Welcome'}))).status,202);
    assert.equal((await send('second')).status,409);
    assert.equal((await (await get('')).json()).busy,true);
    release();
    for(let i=0;i<60 && (await (await get('')).json()).busy;i++) await new Promise(r=>setTimeout(r,10));
    assert.equal((await (await get('')).json()).busy,false);
    const transcript=await (await get('/messages')).text();
    assert.doesNotMatch(transcript,/rawContent|metadata|private diagnostic/);
    assert.equal((await send('Add a theme toggle')).status,202);
    for(let i=0;i<60 && (await (await get('')).json()).busy;i++) await new Promise(r=>setTimeout(r,10));
    assert.equal((await send(JSON.stringify({kind:'shell',command:'echo'}))).status,400);
  }finally{
    release();server.close();
    await prisma.chatMessage.deleteMany({where:{sessionId:s.id}});
    await prisma.session.delete({where:{id:s.id}});
    await prisma.organization.delete({where:{id:org.id}});
    await prisma.user.deleteMany({where:{id:{in:[owner.id,guest.id]}}});
    await prisma.$disconnect();
  }
});
