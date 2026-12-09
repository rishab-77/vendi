import {reserve,release} from '../sessions/actions.ts';
import {activityWindow} from '../sessions/preview.ts';
import {prisma} from '../lib/prisma.ts';
import {env} from '../config/env.ts';
import {HttpError} from '../middleware/errorHandler.ts';
import {e2b} from '../sessions/provider.ts';
import {command,feature,setHeading} from './commands.ts';
import {applyEdit} from './edits.ts';
import {z} from 'zod';
import {workspace,workspaceTools} from './workspace.ts';
import {generate} from './gemini.ts';
import {verify} from '../verify/verifier.ts';

const active=new Map<string,string>();
export const turnState=(id:string)=>({busy:active.has(id),statusText:active.get(id)??null});
const publicFields={id:true,role:true,content:true,createdAt:true} as const;
export async function messages(id:string,after?:string) {
  const cursor=after?await prisma.chatMessage.findFirst({where:{id:after,sessionId:id}}):null;
  if(after && !cursor) throw new HttpError(400,'Invalid message cursor');
  return prisma.chatMessage.findMany({where:{sessionId:id,...(cursor?{OR:[{createdAt:{gt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{gt:cursor.id}}]}:{})},
    orderBy:[{createdAt:'asc'},{id:'asc'}],take:100,select:publicFields});
}
async function background(id:string,request:string) {
  const s=await prisma.session.findUniqueOrThrow({where:{id},include:{project:true}});
  if(s.status!=='RUNNING'||!s.baseSha||!s.sandboxId) throw new Error('Session unavailable');
  const box=await e2b.connect(s.sandboxId, activityWindow(s.expiresAt ?? new Date(s.startedAt.getTime()+s.project.maxSessionDurationMin*60000)));
  const {io,exec}=workspaceTools(box.client);
  const input=command(request);
  const patterns=s.project.allowedFilePatterns;
  const remaining=env.MAX_TOKENS_PER_SESSION-s.totalTokensIn-s.totalTokensOut;
  const usage=async(a:number,b:number)=>{await prisma.session.update({where:{id},data:{totalTokensIn:{increment:a},totalTokensOut:{increment:b}}});};
  const previous=input.kind==='feature'?await prisma.chatMessage.findMany({where:{sessionId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:1,take:6}):[];
  const history=previous.reverse().map(m=>({role:m.role==='USER'?'user':'model',parts:[{text:m.content.slice(0,1600)}]}));
  active.set(id,'Preparing your change…');
  const content=input.kind==='heading'?await setHeading(io,patterns,input.to):
    input.kind==='feature'?await feature(io,s.project,request,history,generate,remaining,usage,text=>active.set(id,text)):
    await applyEdit(io,s.project.allowedFilePatterns,input,async notes=>{
    if(s.totalTokensIn+s.totalTokensOut>=env.MAX_TOKENS_PER_SESSION)throw new Error('Budget exceeded');
    const response=await generate({contents:[{role:'user',parts:[{text:'Write a concise Markdown README section using only these supplied facts. Return Markdown only. No HTML or images.\n'+notes}]}],generationConfig:{maxOutputTokens:1600}});
    const result=z.object({candidates:z.array(z.object({content:z.object({parts:z.array(z.object({text:z.string()}))})})),usageMetadata:z.object({promptTokenCount:z.number(),candidatesTokenCount:z.number().default(0)})}).parse(response);
    await prisma.session.update({where:{id},data:{totalTokensIn:{increment:result.usageMetadata.promptTokenCount},totalTokensOut:{increment:result.usageMetadata.candidatesTokenCount}}});
    return z.string().trim().min(1).max(12000).parse(result.candidates[0].content.parts.map(p=>p.text).join(''));
  });
  active.set(id,'Checking changed files…');
  const report=await verify({exec,cwd:workspace,baseSha:s.baseSha,request,allowedFilePatterns:s.project.allowedFilePatterns,testCmd:s.project.testCommand??undefined});
  await prisma.$transaction([
    prisma.session.update({where:{id},data:{verdict:{...report}}}),
    prisma.chatMessage.create({data:{sessionId:id,role:'ASSISTANT',content}})
  ]);
}
export async function submit(id:string,content:string) {
  if(!reserve(id)) throw new HttpError(409,'A turn is already running');
  active.set(id,'Starting your request…');
  try {
    const session=await prisma.session.findUniqueOrThrow({where:{id}});
    if(session.status!=='RUNNING') throw new HttpError(409,'Session is not running');
    let change;try{change=command(content)}catch{throw new HttpError(400,'Describe the change in plain language.')}
    if(change.kind==='feature'||change.kind==='readme'){
      if(!env.GEMINI_API_KEY)throw new HttpError(409,'Set GEMINI_API_KEY in the server environment and restart Vendi for feature or README requests.');
      if(session.totalTokensIn+session.totalTokensOut>=env.MAX_TOKENS_PER_SESSION)throw new HttpError(409,'This session has reached its AI token limit.');
    }
    if (!session.sandboxId || !session.expiresAt) throw new HttpError(409,'Session unavailable');
    const now=Date.now();
    if(session.idleExpiresAt && session.idleExpiresAt.getTime()<=now)throw new HttpError(409,'Session is idle and has expired');
    const ttl=activityWindow(session.expiresAt,now);
    await e2b.extend(session.sandboxId,ttl);
    const message=await prisma.$transaction(async tx=>{
      const changed=await tx.session.updateMany({where:{id,status:'RUNNING',expiresAt:{gt:new Date()}},data:{idleExpiresAt:new Date(now+ttl)}});
      if(!changed.count)throw new HttpError(409,'Session expired');
      return tx.chatMessage.create({data:{sessionId:id,role:'USER',content},select:{id:true}});
    });
    void background(id,content).catch(async()=>{
      await prisma.chatMessage.create({data:{sessionId:id,role:'ASSISTANT',content:'The turn could not be completed. Please try again.'}});
    }).catch(()=>console.error('Could not save failed turn',id)).finally(()=>{active.delete(id);release(id);});
    return message;
  } catch(error) {active.delete(id);release(id);throw error;}
}
