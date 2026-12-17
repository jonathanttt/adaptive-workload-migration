import { evaluate, scenarios } from './migration.mjs';

console.table(Object.entries(scenarios).map(([scenario, inputs]) => {
  const {plans, action, reason, savedSeconds} = evaluate(inputs);
  const times = Object.fromEntries(plans.map(p => [p.mode + '_s', p.total]));
  return {scenario, ...times, action, reason, savedSeconds};
}));
