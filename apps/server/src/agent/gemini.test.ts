import test from 'node:test';
import assert from 'node:assert/strict';
test('a timeout retries once, including while reading the response body',async t=>{
  Object.assign(process.env,{DATABASE_URL:'postgresql://localhost/test',ENCRYPTION_KEY:'00'.repeat(32),SESSION_SECRET:'x'.repeat(32),GEMINI_API_KEY:'fixture',GEMINI_TIMEOUT_MS:'120000'});
  const {generate}=await import('./gemini.ts');
  let calls=0;
  const timeout=()=>new DOMException('timeout','TimeoutError');
  t.mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(calls===1)return {ok:true,json:async()=>{throw timeout()}};
    if(calls===2)return Response.json({candidates:[]});
    throw timeout();
  });
  assert.deepEqual(await generate({}),{candidates:[]});
  await assert.rejects(generate({}),{name:'TimeoutError'});
  assert.equal(calls,4);
});
