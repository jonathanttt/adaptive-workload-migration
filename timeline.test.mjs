import assert from "node:assert/strict";
import test from "node:test";
import { scenarios } from "./migration.mjs";
import { position, timeline } from "./timeline.mjs";

test("restore spends eight seconds copying state and restart repeats thirty seconds of work", () => {
  const { rows: [stay, restart, restore], span } = timeline();
  assert.equal(span, 60);
  assert.equal(position(stay, 0).phase, "compute");
  assert.equal(position(restart, 5).phase, "replay");
  assert.equal(position(restart, 35).phase, "compute");
  assert.deepEqual([0,2,10,13,37].map(t => position(restore, t).phase),
    ["pause","transfer","warmup","compute","done"]);
  assert.deepEqual(position(restore, span), { phase: "done", elapsed: 37 });
});

test("every scenario retains serial costs and tie boundaries", () => {
  for (const options of [...Object.values(scenarios), {compatible:false}, {downtime:0, warmup:0, checkpointMB:0},
    {remaining:5100, sourceRate:35, targetRate:115, goodputMBps:65}]) {
    const {result, rows, span} = timeline(options);
    assert.equal(rows.length, options.compatible === false ? 2 : 3);
    for (const r of rows) {
      assert.equal(r.segments.at(-1).end, r.total);
      assert.equal(position(r, span).phase, "done");
      assert.equal(position(r, -1).elapsed, 0);
      for (const s of r.segments) {
        assert.ok(s.duration > 0);
        assert.equal(position(r, s.start).phase, s.key);
      }
    }
    assert.equal(result.action === "INFEASIBLE", rows.every(r => !r.meetsDeadline));
  }
});
