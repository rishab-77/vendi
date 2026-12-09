import test from 'node:test';
import assert from 'node:assert/strict';
import {command,feature,setHeading,indexFiles} from './commands.ts';
function workspace(files:Record<string,string>){
 return {list:async()=>Object.keys(files),read:async(p:string)=>files[p],write:async(p:string,v:string)=>{files[p]=v},command:async()=>{throw Error('Unexpected command')}};
}
test('extracts the replacement instead of pasting the whole instruction',()=>{
 assert.deepEqual(command('Change the homepage heading from llll to Welcome to Vendi'),{kind:'text',from:'llll',to:'Welcome to Vendi'});
 assert.deepEqual(command('Set the homepage heading to “Welcome to Vendi”'),{kind:'heading',to:'Welcome to Vendi'});
 assert.equal(command('Change #ffffff to #112233').kind,'color');
 assert.equal(command('Generate a README for this demo').kind,'readme');
 assert.equal(command('Add a dark mode switch').kind,'feature');
});
test('repairs a mistaken heading and refuses ambiguous pages',async()=>{
 const files:Record<string,string>={'index.html':'<h1 class="hero">Change the homepage heading from llll to Welcome to Vendi</h1>'};
 const io=workspace(files);
 await setHeading(io,['**'],'Welcome to Vendi');
 assert.equal(files['index.html'],'<h1 class="hero">Welcome to Vendi</h1>');
 files['other.html']='<h1>Other</h1>';
 assert.match(await setHeading(io,['**'],'New'),/Several/);
 assert.equal(files['other.html'],'<h1>Other</h1>');
});
test('local indexing follows relative imports',async()=>{
 const files={'src/App.tsx':"import './theme.css'",'src/other.ts':'','src/theme.css':''};
 assert.deepEqual((await indexFiles(workspace(files),Object.keys(files),'app')).slice(0,2),['src/App.tsx','src/theme.css']);
});
test('simulated model creates and wires a feature but cannot write outside scope',async()=>{
 const files:Record<string,string>={'index.html':'<main></main>'};
 const calls=[
  {name:'write_file',args:{path:'private.js',content:'denied'}},
  {name:'write_file',args:{path:'src/theme.js',content:'document.body.classList.toggle("dark")'}},
  {name:'edit_file',args:{path:'index.html',old:'</main>',new:'</main><script src="src/theme.js"></script>'}},
  {name:'finish',args:{summary:'Added the theme.'}}
 ];
 const result=await feature(workspace(files),{allowedFilePatterns:['index.html','src/**']},'Add theme',[],async()=>({candidates:[{content:{role:'model',parts:[{functionCall:calls.shift()}]}}]}),500,async()=>{},()=>{});
 assert.match(result,/Added the theme/);
 assert.ok(files['src/theme.js']);assert.match(files['index.html'],/theme.js/);assert.equal(files['private.js'],undefined);
});
