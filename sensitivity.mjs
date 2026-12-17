import { evaluate } from './migration.mjs';

// Sweep a single variable, holding every other user-selected condition fixed.
export function sweep(options) {
  return Array.from({length:80}, (_, index) => {
    const goodputMBps = (index + 1) * 5;
    const decision = evaluate({...options, goodputMBps});
    const time = mode => decision.plans.find(p => p.mode === mode)?.total ?? null;
    return {goodputMBps, staySeconds:time('STAY'), restartSeconds:time('RESTART'),
      restoreSeconds:time('RESTORE'), action:decision.action, reason:decision.reason};
  });
}

export function csv(options) {
  const rows = sweep(options);
  const columns = Object.keys(rows[0]);
  return [columns.join(','), ...rows.map(row => columns.map(k => row[k]).join(','))].join('\r\n') + '\r\n';
}
