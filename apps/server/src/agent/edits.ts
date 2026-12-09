import {z} from 'zod';
import {makeTools,type ToolIO} from './tools.ts';
import {globToRegExp,SENSITIVE} from '../verify/verifier.ts';
const text=z.string().trim().min(1).max(250).regex(/^[\p{L}\p{N} .,!?()’–:;%-]+$/u);
const color=z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const edit=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('text'),from:text,to:text}),
 z.object({kind:z.literal('color'),from:color,to:color}),
 z.object({kind:z.literal('readme'),notes:z.string().trim().min(1).max(1800)})
]);
export async function applyEdit(io:ToolIO,patterns:string[],input:z.infer<typeof edit>,draft:(notes:string)=>Promise<string>){
 const allowed=patterns.map(globToRegExp);
 const accepts=(p:string)=>!SENSITIVE.test(p)&&!p.includes('..')&&allowed.some(r=>r.test(p));
 const files=await io.list();
 const tool=makeTools(io,patterns);
 if(input.kind==='readme'){
   if(!accepts('README.md'))return 'Ask your developer to allow README.md in project settings.';
   const existing=files.includes('README.md')?await io.read('README.md'):'';
   const markdown=await draft(input.notes);
   const result=await tool('write_file',{path:'README.md',content:[existing.trimEnd(),markdown.trim()].filter(Boolean).join('\n\n')+'\n'});
   return result==='Saved'?'README draft added. Review it in the pull request.\n\n'+markdown:'Could not save README.md.';
 }
 if(input.from===input.to)return 'Choose a different replacement.';
 const candidates=files.filter(p=>accepts(p)&&(input.kind==='text'?/\.(html|jsx|tsx)$/:/\.css$/).test(p));
 if(candidates.length>100)return 'Ask a developer to narrow the editable files to 100 or fewer.';
 let match:{path:string,old:string,new:string}|undefined;
 for(const path of candidates){
   const source=await io.read(path);
   const pattern=input.kind==='text'?/(>[ \t]*)([^<>\n]+?)([ \t]*)(?=<)/g:/(:\s*)(#[\da-f]{6})(?=\s*[;}])/gi;
   for(const m of source.matchAll(pattern)){
     if(input.kind==='text'?m[2]!==input.from:m[2].toLowerCase()!==input.from.toLowerCase())continue;
     if(match)return 'Several places match. Ask a developer to narrow the editable files.';
     match={path,old:m[0],new:m[1]+input.to+(m[3]??'')};
   }
 }
 if(!match)return 'No exact match in editable files. Check the wording or colour and try again.';
 return await tool('edit_file',match)==='Saved'?'Updated '+input.from+' to '+input.to+'. Check the preview before sending for review.':'Could not safely replace this value.';
}
