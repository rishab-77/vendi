import {env} from '../src/config/env.ts';
import {generate} from '../src/agent/gemini.ts';
console.log('Effective model:',env.GEMINI_MODEL);
const start=Date.now();
try {
  const result=await generate({contents:[{role:'user',parts:[{text:'Reply with OK.'}]}]});
  if(!result.candidates?.[0]?.content?.parts?.length)throw new Error('Empty response');
  console.log('Gemini responded in',Date.now()-start,'ms');
} catch(error) {
  const e=error as Error & {cause?:{code?:string}};
  console.error('Probe failed:',e.name,e.cause?.code??'',/^(Gemini|GEMINI_)/.test(e.message)?e.message:'Connection or response error');
  process.exitCode=1;
}
