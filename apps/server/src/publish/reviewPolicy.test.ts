import test from 'node:test';
import assert from 'node:assert/strict';
import {canMerge} from './reviewPolicy.ts';
test('merge requires an eligible reviewer, current revision, approval and passing scan',()=>{
 assert.equal(canMerge(true,'a','a',true,'success'),true);
 assert.equal(canMerge(false,'a','a',true,'success'),false);
 assert.equal(canMerge(true,'b','a',true,'success'),false);
 assert.equal(canMerge(true,'a','a',false,'success'),false);
 for(const state of [null,'pending','failure','skipped','cancelled'])assert.equal(canMerge(true,'a','a',true,state),false);
});
