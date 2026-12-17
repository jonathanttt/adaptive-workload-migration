import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, scenarios } from './migration.mjs';

test('only restart replays prior work; only restore pays the transfer', () => {
  const r = evaluate();
  assert.deepEqual(r.plans.map(p => [p.total, p.transfer, p.replay]),
    [[60,0,0], [59,0,30], [37,8,0]]);
  assert.equal(r.action, 'RESTORE');
  assert.equal(r.savedSeconds, 23);
});
test('a slow link erases the restore benefit; one second does not justify a restart', () => {
  const r = evaluate(scenarios.slowLink);
  assert.equal(r.fastest, 'RESTART');
  assert.equal(r.reason, 'SMALL_GAIN');
  assert.equal(r.action, 'STAY');
  assert.equal(evaluate({...scenarios.slowLink, minGain: 1}).action, 'RESTART');
});
test('little completed work favors recomputation; little remaining work favors staying', () => {
  assert.equal(evaluate(scenarios.early).action, 'RESTART');
  assert.equal(evaluate(scenarios.late).action, 'STAY');
});
test('at exact break-even prefer staying; crossing it changes the optimum', () => {
  const p = {sourceRate: 1, targetRate: 2, completed: 20, remaining: 26, minGain: 0};
  const r = evaluate(p);
  assert.equal(r.plans[2].breakEven, 26);
  assert.equal(r.plans[1].breakEven, 30);
  assert.equal(r.action, 'STAY');
  assert.equal(evaluate({...p, remaining: 27}).action, 'RESTORE');
});
test('a target no faster than the source has no strict break-even', () => {
  for (const targetRate of [25, 40]) {
    const r = evaluate({targetRate});
    assert.equal(r.action, 'STAY');
    assert.ok(r.plans.every(p => p.breakEven === null));
  }
});
test('incompatible state excludes restore, even for a deadline rescue', () => {
  const r = evaluate({compatible: false, deadline: 45});
  assert.equal(r.plans.length, 2);
  assert.equal(r.action, 'INFEASIBLE');
  assert.equal(r.savedSeconds, null);
});
test('cooldown blocks discretionary moves but a feasible deadline overrides both guards', () => {
  assert.equal(evaluate(scenarios.cooldown).reason, 'COOLDOWN');
  const rescue = evaluate({...scenarios.urgent, deadline: 37, minGain: 100});
  assert.equal(rescue.action, 'RESTORE');
  assert.equal(rescue.reason, 'DEADLINE_RESCUE');
  assert.equal(evaluate({deadline: 36.99}).action, 'INFEASIBLE');
});
test('no progress needs no replay; a complete job never moves', () => {
  const r = evaluate({completed: 0, goodputMBps: 0.001});
  assert.equal(r.action, 'RESTART');
  assert.equal(r.plans[1].replay, 0);
  assert.equal(evaluate({remaining: 0, deadline: 0}).action, 'COMPLETE');
});
test('invalid rates, durations, state and keys are rejected', () => {
  for (const x of [{remaining: -1}, {completed: -1}, {targetRate: NaN}, {sourceRate: 0},
    {goodputMBps: 0}, {deadline: Infinity}, {compatible: 1}, {downtime: -1}, {typo: 2}])
    assert.throws(() => evaluate(x));
});
