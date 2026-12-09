import { declarations } from './tools.ts';
import type { SdkMessage } from './filter.ts';
export interface Part {
  text?: string; thought?: boolean; thoughtSignature?: string;
  functionCall?: {name?: string; args?: unknown; id?: string};
  functionResponse?: {name: string; id?: string; response: {result: string}};
}
export interface Content {role: string; parts: Part[]}
export interface Reply {
  candidates?: {content?: Content}[];
  usageMetadata?: {promptTokenCount?: number; totalTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number};
}
export type Generate = (body: Record<string,unknown>) => Promise<Reply>;
export function tokenUsage(r: Reply) {
  const u = r.usageMetadata;
  const input = u?.promptTokenCount ?? 0;
  return {input, output: Math.max(0,(u?.totalTokenCount ?? (input+(u?.candidatesTokenCount??0)+(u?.thoughtsTokenCount??0)))-input)};
}
interface Turn {
  contents: Content[]; instruction: string; remaining: number; generate: Generate;
  tool(name: string,args: unknown): Promise<string>;
  emit(event: SdkMessage): void;
  usage(input: number,output: number): Promise<void>;
}
const labels: Record<string,string> = {read_file:'Read',list_files:'Read',edit_file:'Edit',write_file:'Write',run_command:'Bash'};
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)]));
  return value;
}
export async function loop(t: Turn) {
  const contents = [...t.contents];
  const repeats = new Map<string,number>();
  let input=0, output=0, summary='I reached the step limit.', failed=true;
  turn: for (let i=0;i<12;i++) {
    const available=t.remaining-input-output;
    if (available<=0) { summary='The session token limit was reached.'; break; }
    let reply: Reply;
    try {
      reply=await t.generate({contents,systemInstruction:{parts:[{text:t.instruction}]},tools:[{functionDeclarations:declarations}],generationConfig:{maxOutputTokens:Math.min(4096,available)}});
    } catch (error) {
      if (error instanceof Error) {
        const cause = error.cause as { code?: string } | undefined;
        console.error('[Gemini call failed]', error.name, error.message, cause?.code);
      }
      summary = error instanceof Error && error.name==='TimeoutError'
        ? 'Gemini timed out after retrying. Check your connection or try a smaller change.'
        : error instanceof Error && /^Gemini returned HTTP [0-9]{3}$/.test(error.message)
          ? error.message+'. Check the server terminal for details.'
          : 'The model is unavailable. Please try again shortly.';
      break;
    }
    const u=tokenUsage(reply);
    input+=u.input; output+=u.output;
    await t.usage(u.input,u.output);
    if (input+output>=t.remaining) { summary='The session token limit was reached.'; break; }
    const content=reply.candidates?.[0]?.content;
    if (!content?.parts?.length) { summary='The model returned no usable reply.'; break; }
    contents.push(content);
    const calls=content.parts.flatMap(p=>p.functionCall?[p.functionCall]:[]);
    if (!calls.length) {
      summary=content.parts.filter(p=>!p.thought).map(p=>p.text??'').join('').trim();
      failed=!summary; summary ||= 'The model returned no answer.'; break;
    }
    const parts: Part[]=[];
    for (const call of calls) {
      const name=call.name || 'unknown';
      const key=JSON.stringify([name,stable(call.args)]);
      const count=(repeats.get(key)??0)+1; repeats.set(key,count);
      if (count>=3) {summary='I stopped because the same action kept repeating.'; break turn;}
      const result=await t.tool(name,call.args??{});
      if (Object.hasOwn(labels,name)) {
        const path=(call.args as {path?:unknown}|null)?.path;
        t.emit({type:'assistant',message:{content:[{type:'tool_use',name:labels[name],input:result.startsWith('Error:')?{}:{file_path:path}}]}});
      }
      parts.push({functionResponse:{name,...(call.id?{id:call.id}:{}),response:{result}}});
      if(name==='finish' && !result.startsWith('Error:')) {summary=result;failed=false;break turn;}
    }
    contents.push({role:'user',parts});
  }
  t.emit({type:'result',result:summary,is_error:failed,usage:{input_tokens:input,output_tokens:output}});
  return {failed, summary};
}
