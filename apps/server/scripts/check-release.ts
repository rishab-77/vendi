// Start the Vendi API first. Each mode creates its own development project.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {setTimeout as sleep} from 'node:timers/promises';

const [mode, branch='main']=process.argv.slice(2);
assert.ok(['preview','blocked','lifetime','pr','merge','discard'].includes(mode),'Choose preview, blocked, lifetime, pr, merge or discard');
if(mode==='merge') assert.match(branch,/^vendi-check-[a-zA-Z0-9-]+$/,'Merge check requires a dedicated vendi-check-* target branch');
const root='http://127.0.0.1:3000';
let cookie='';
async function api(path:string,body?:unknown) {
  const response=await fetch(root+path,{method:body===undefined?'GET':'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(body)});
  if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie')!.split(';')[0];
  if(!response.ok)throw new Error(path+' returned '+response.status+' '+(await response.text()).slice(0,400));
  return response.json();
}
async function inspectPreview(url:string,label:string) {
  console.log(label,url);
  if(process.stdin.isTTY) {
    const input=createInterface({input:process.stdin,output:process.stdout});
    try {await input.question('Check the text in your browser, then press Return. ');}
    finally {input.close();}
  }
}
await api('/auth/dev-login',{email:'rishab@example.com'});
const org=await api('/orgs',{name:'Release check',slug:'release-'+randomUUID()});
const fullstack=mode==='preview'||mode==='lifetime'||mode==='blocked';
const repo=fullstack?'rishab-77/vendi-test-fullstack':'rishab-77/vendi-test-app';
const project=await api('/orgs/'+org.id+'/projects',{
  name:'Release fixture',githubRepoFullName:repo,githubRepoUrl:'https://github.com/'+repo,
  defaultBranch:branch,allowedFilePatterns:fullstack?['server.mjs']:['index.html'],testCommand:'npm run build',
  previewPort:5173,maxSessionDurationMin:55,...(fullstack?{backendPort:4100,backendStartCommand:'npm run backend',frontendStartCommand:mode==='blocked'?'env -u __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS npm run dev -- --config vite.blocked.config.js':'npm run dev',backendUrlEnvVar:'VITE_API_URL'}:{})
});
if(mode==='blocked') {
  await assert.rejects(api('/sessions',{projectId:project.id}), /502.*The preview host isn't allowed/);
  console.log('External probe correctly rejected the sandbox preview.');
  process.exit(0);
}
const s=await api('/sessions',{projectId:project.id});
const path='/sessions/'+s.id;
console.log('Session',s.id,'sandbox',s.sandboxId,'deadline',s.expiresAt);
async function turn(content:string) {
  const msg=await api(path+'/messages',{content});
  const deadline=Date.now()+10*60000;
  while(Date.now()<deadline) {
    const state=await api(path);
    if(!state.busy) {
      const [reply]=await api(path+'/messages?after='+msg.id);
      assert.equal(reply?.role,'ASSISTANT');console.log(reply.content);
      return state;
    }
    await sleep(1500);
  }
  throw new Error('Turn timed out');
}
let finished=false;
try {
  if(fullstack) {
    const backend=new URL(s.previewUrl);
    backend.hostname=backend.hostname.replace(/^5173-/,'4100-');backend.pathname='/api/hello';
    async function hello() {
      const r=await fetch(backend,{headers:{Origin:s.previewUrl}});
      assert.equal(r.headers.get('access-control-allow-origin'),s.previewUrl);
      assert.equal(r.status,200);return (await r.json()).message;
    }
    assert.equal(await hello(),'Hello from the backend');
    await inspectPreview(s.previewUrl,'Expected visible text: Hello from the backend.');
    if(mode==='lifetime'){
      const started=new Date(s.startedAt).getTime();
      async function waitUntil(minutes:number) {
        const target=started+minutes*60000;
        while(Date.now()<target){
          console.log('Session age (minutes):',Math.floor((Date.now()-started)/60000));
          await sleep(Math.min(60000,target-Date.now()));
        }
      }
      await waitUntil(20);
      await turn('Read server.mjs and summarize what it serves in one sentence.');
      await waitUntil(31);
      assert.equal(await hello(),'Hello from the backend');
      assert.equal((await api(path)).status,'RUNNING');
    }else{
      await turn('Change only the message returned by /api/hello to "Hello from Vendi Phase 6".');
      assert.equal(await hello(),'Hello from Vendi Phase 6');
      await inspectPreview(s.previewUrl,'Reload the preview. Expected visible text: Hello from Vendi Phase 6.');
    }
  }else if(mode==='pr'||mode==='merge'){
    await turn('Change the heading in index.html to Hello Vendi');
    const result=await api(path+'/publish',{mode:mode==='pr'?'pr':'main'});
    finished=true;console.log(result);
    assert.equal(result.status,'COMPLETED');
    const resultUrl=new URL(result.prUrl);
    const endpoint='https://api.github.com/repos/'+repo+'/pulls/'+resultUrl.pathname.split('/').pop();
    const info=await fetch(endpoint);assert.equal(info.status,200);
    const pr=await info.json();assert.equal(pr.base.ref,branch);assert.equal(pr.head.ref,s.branchName);
    const list=await fetch(endpoint+'/files');assert.equal(list.status,200);
    assert.deepEqual((await list.json()).map((f:{filename:string})=>f.filename),['index.html']);
    if(result.outcome==='COMMITTED_TO_MAIN')assert.ok(pr.merged);
  }
  if(!finished) {
    const result=await api(path+'/discard',{});
    finished=true;assert.equal(result.outcome,'DISCARDED');
  }
  assert.equal((await api(path)).status,'COMPLETED');
  console.log('API check passed. Confirm the sandbox is stopped in E2B:',s.sandboxId);
}finally{
  if(!finished){
    const state=await api(path);
    if(state.status==='RUNNING'&&mode!=='pr'&&mode!=='merge')await api(path+'/discard',{});
    else console.log('Session status:',state.status,'Retry an unfinished publish with the same requester and mode.');
  }
}
