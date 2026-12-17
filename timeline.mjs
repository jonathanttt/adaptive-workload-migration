import { evaluate } from "./migration.mjs";

// Animate the evaluator's serial phases on one clock relative to the decision.
export function timeline(options) {
  const result = evaluate(options);
  const rows = result.plans.map(plan => {
    let end = 0;
    const segments = [];
    for (const key of ["pause", "transfer", "warmup", "replay", "compute"]) {
      const duration = plan[key];
      if (!duration) continue;
      const start = end;
      end += duration;
      segments.push({ key, start, end, duration });
    }
    return { ...plan, segments };
  });
  return { result, rows, span: Math.max(0, ...rows.map(r => r.total)) };
}

export function position(row, clock) {
  const elapsed = Math.max(0, Math.min(row.total, clock));
  const phase = row.segments.find(s => s.end > elapsed)?.key ?? "done";
  return { phase, elapsed };
}
