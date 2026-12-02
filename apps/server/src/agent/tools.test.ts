import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTools} from './tools.ts';
test('tool guards reject traversal, private paths, overlap and invented commands', async () => {
  const tool = makeTools({list:async()=>[],read:async()=>'aaa',write:async()=>assert.fail(),command:async()=>assert.fail()},['src/**']);
  for (const path of ['../x','/tmp/x','.git/config','node_modules/a','src/.env','index.html'])
    assert.match(await tool('write_file',{path,content:'x'}),/^Error/);
  assert.match(await tool('edit_file',{path:'src/a',old:'aa',new:'b'}),/exactly once/);
  assert.match(await tool('run_command',{name:'pwd'}),/^Error/);
});
