import test from 'node:test';
import assert from 'node:assert/strict';
import {applyEdit,edit} from './edits.ts';
const files:Record<string,string>={'index.html':'<h1>Hello</h1>','a.css':'a { color: #123456; }','README.md':'Original'};
const io={list:async()=>Object.keys(files),read:async(p:string)=>files[p],write:async(p:string,v:string)=>{files[p]=v},command:async()=>''};
const never=async()=>{throw Error('Unexpected model call')};
test('text and CSS edits find files automatically without a model',async()=>{
 await applyEdit(io,['**'],{kind:'text',from:'Hello',to:'Welcome'},never);
 await applyEdit(io,['**'],{kind:'color',from:'#123456',to:'#ffffff'},never);
 assert.equal(files['index.html'],'<h1>Welcome</h1>');
 assert.equal(files['a.css'],'a { color: #ffffff; }');
});
test('ambiguous matches and forbidden paths leave files unchanged',async()=>{
 files['b.html']=files['index.html'];
 const before={...files};
 for(const patterns of [['**'],[]])await applyEdit(io,patterns,{kind:'text',from:'Welcome',to:'Other'},never);
 assert.deepEqual(files,before);
 assert.equal(edit.safeParse({kind:'text',from:'Hello',to:'<script>'}).success,false);
});
test('only explicit documentation requests use generation and preserve existing content',async()=>{
 const input={kind:'readme' as const,notes:'Install'};
 await applyEdit(io,[],input,never);
 await applyEdit(io,['README.md'],input,async notes=>'## '+notes);
 assert.equal(files['README.md'],'Original\n\n## Install\n');
});
