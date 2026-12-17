import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline } from './migration.mjs';
import { sweep, csv } from './sensitivity.mjs';

test('first selected restore is a sampled threshold, with a minimum gain guard', () => {
  const rows = sweep(baseline);
  assert.equal(rows.length, 80);
  assert.equal(rows.find(row => row.action === 'RESTORE').goodputMBps, 35);
  assert.equal(rows[5].action,'STAY');
  assert.ok(rows.every(row => row.staySeconds===60 && row.restartSeconds===59));
  assert.equal(sweep({...baseline,minGain:0})[0].action, 'RESTART');
});
test('CSV preserves an unavailable restore as an empty cell', () => {
  const lines = csv({...baseline,compatible:false}).trim().split('\r\n');
  assert.equal(lines.length,81);
  assert.match(lines[1],/^5,60,59,,STAY,SMALL_GAIN$/);
});
