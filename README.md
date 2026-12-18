# Adaptive Workload Migration

**Compute Lab 06 / 09** · [Open demo](https://jonathanttt.github.io/adaptive-workload-migration/) · [All labs](https://github.com/jonathanttt/compute-lab-integration#lab-directory) · [← 05 Worker placement](https://github.com/jonathanttt/network-aware-placement) · [07 Dora placement →](https://github.com/jonathanttt/dora-placement-planner)

Will the saved compute time pay for the move?

### Guided replay

Compare continuing, restarting and restoring on a shared simulated clock. Change the transfer rate or remaining deadline to see which option finishes in time. The animation performs no file transfer.

Choose a scenario above the animation. Pause, jump to a numbered step, or replay the sequence. Detailed controls remain below. With reduced motion enabled, the lesson opens on its result and plays only on request.

**[Open the interactive demo ↗](https://jonathanttt.github.io/adaptive-workload-migration/)** · Compare staying, restarting and restoring a checkpoint as bandwidth and deadlines change.

Should a running job switch to a faster machine? This dependency-free Node.js 22 model compares **staying**, **restarting from scratch**, and **restoring a compatible checkpoint**. The browser and CLI use the same pure decision function.

## Find where the recommendation changes

Expand **調整原機速度、停機與收益門檻** in the demo to edit source speed, downtime, warm-up and minimum required savings. The sensitivity strip and downloadable CSV call the same decision function at 80 transfer rates from 5 to 400 MB/s. All other inputs stay fixed. Rates are sampled at 5 MB/s intervals. The default first recommends restore at the 35 MB/s sample. Disabled restore costs appear as blank CSV fields. See the [integrated lab](https://jonathanttt.github.io/compute-lab-integration/) for placement before the migration decision.

## Reproduce the examples

```sh
node demo.mjs
node --test
```

Serve this directory with a static HTTP server for the interactive page. Select a scenario, change one slider, and inspect the three estimated completion times. The browser only computes local estimates.

| Scenario | Stay | Restart | Restore | Recommendation |
|---|---:|---:|---:|---|
| Baseline | 60 s | 59 s | 37 s | Restore, saving 23 s |
| Effective transfer rate falls from 100 to 10 MB/s | 60 s | 59 s | 109 s | Stay, since restart saves only 1 s |
| Only 100 units completed | 60 s | 30 s | 37 s | Restart |
| 12 s of cooldown left, deadline in 45 s | 60 s | 59 s | 37 s | Restore to meet the deadline |
| Deadline in 30 s | 60 s | 59 s | 37 s | Infeasible |

## Cost model

All times start **now**. Past elapsed time is sunk. A restart must replay completed work, while a restore preserves progress. Assume independent, uniform work units and serial phases. Let R be remaining work, C completed work, S and T source and target rates in units/s, D pause time, W warm-up time, B checkpoint size in decimal MB and G application goodput in MB/s.

```text
stay    = R/S
restart = D + W + C/T + R/T
restore = D + B/G + W + R/T
```

The example uses R = 2400, C = 3000, S = 40, T = 100, D = 2 s, W = 3 s, B = 800 MB and G = 100 MB/s. Pause includes quiescing and any state preparation. Warm-up includes target initialization. Adjust these estimates if measuring a real executor.

For either move, let H be its cost before computing the remaining work. It strictly beats staying when T > S and **R > H / (1/S − 1/T)**. Below or at source speed, no positive amount of remaining work makes switching faster. The break-even output is then null. The baseline restore needs at least 867 whole remaining units to save time, or 1,200 to save the default five seconds, holding completed work and checkpoint size fixed.

## Decision order

1. Zero remaining work returns COMPLETE. Exclude RESTORE when checkpointing is disabled or incompatible.
2. Pick the shortest time, preferring STAY and then RESTART on ties. If even the fastest misses the relative deadline, return INFEASIBLE. Equality meets the deadline.
3. If staying would miss the deadline, choose the fastest feasible move even during cooldown.
4. Otherwise, stay during any positive cooldown or when the gain falls below the configured minimum. The caller supplies the remaining cooldown at each decision. This is a one-step policy and does not simulate waiting and then switching.

## Boundaries

This is a deterministic simulator. It implements no checkpoint capture, GPU memory transfer or KV-cache migration. Restart assumes safe replay, available inputs and no duplicate side effects. Restore assumes the target supports the exact saved state. A real inference workload can have different prefill and decode costs, changing token rates, queue delays, and state size that grows with context. Measure those separately before applying this model. The tests verify arithmetic and policy boundaries, not real-world performance or a deadline guarantee.
