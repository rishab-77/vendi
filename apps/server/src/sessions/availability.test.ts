import test from 'node:test';
import assert from 'node:assert/strict';
import { availableSession } from './availability.ts';

test('expired previews no longer block starting a new session', () => {
  const row = {status:'RUNNING', expiresAt:new Date(200), idleExpiresAt:new Date(100)};
  assert.equal(availableSession(row,99),true);
  assert.equal(availableSession(row,100),false);
  assert.equal(availableSession({...row,status:'STARTING',idleExpiresAt:null},200),false);
  assert.equal(availableSession({...row,status:'STOPPING'},300),true);
});
