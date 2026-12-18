import {baseline, scenarios, evaluate} from './migration.mjs';
import { sweep, csv } from './sensitivity.mjs';
import { migrationLesson } from './walk.mjs';

const lab = document.querySelector('#lab');
const modes = {STAY:'留在原機', RESTART:'從頭重算', RESTORE:'搬移檢查點', INFEASIBLE:'都會逾時'};
const presets = {normal:'一般', slowLink:'慢速網路', early:'剛開始', late:'接近完成',
  cooldown:'冷卻中', urgent:'即將到期', impossible:'無法達標'};
const segments = [
  ['pause','停機','#ec8475'], ['transfer','傳輸','var(--orange)'], ['warmup','暖機','#bb9bfb'],
  ['replay','重算','var(--blue)'], ['compute','剩餘運算','var(--green)']
];
const sliders = [
  ['remaining','剩餘工作',100,6000,100,'單位'],
  ['completed','已完成工作',0,6000,100,'單位'],
  ['targetRate','目的地速度',10,200,5,'單位/s'],
  ['goodputMBps','有效傳輸速率',5,400,5,'MB/s'],
  ['checkpointMB','檢查點大小',0,2400,50,'MB'],
  ['deadline','距離期限',5,200,5,'s'],
  ['cooldownLeft','冷卻剩餘時間',0,60,1,'s'],
  ['sourceRate','原機速度',10,200,5,'單位/s'],
  ['downtime','停機時間',0,30,1,'s'],
  ['warmup','暖機時間',0,60,1,'s'],
  ['minGain','最低節省時間',0,60,1,'s']
];
const fmt = n => String(Number(n.toFixed(2)));
const reasons = {
  GAIN:'搬移後的淨收益達到最低節省門檻。',
  SMALL_GAIN:'移動雖然更快，但省下的時間不足。暫時留在原機，避免反覆切換。',
  LOCAL_FASTEST:'留在原機已經最快，移動無法縮短時間。',
  COOLDOWN:'原機能準時完成。冷卻期間暫不切換，等下次評估。',
  DEADLINE_RESCUE:'原機會逾時。為了趕上期限，這次可略過冷卻與最低收益門檻。',
  DEADLINE_MISS:'最快方案仍會逾時，請調整期限或減少工作量。'
};
lab.innerHTML = `
<style>
#lab .mg-presets{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:16px}
#lab .mg-presets button{padding:6px 11px}
#lab .mg-cost{padding:12px 14px;border:1px solid var(--line);border-radius:8px}
#lab .mg-chosen{border-color:#25745f;background:#132e2b}
#lab .mg-track{height:25px;display:flex;overflow:hidden;border-radius:6px;background:#253342;margin:9px 0}
#lab .mg-keys{display:flex;flex-wrap:wrap;gap:6px 15px}
#lab .mg-keys i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
#lab .mg-rows{display:grid;gap:10px}
#lab .mg-total{font-weight:700;font-size:18px}
#lab .mg-controls{display:grid;gap:10px}
#lab .mg-controls input{margin-bottom:0}
#lab .mg-controls output{font-size:13px}
#lab .mg-warn{color:var(--orange)}
#mg-rail{display:grid;grid-template-columns:repeat(80,minmax(0,1fr));gap:1px}
#mg-rail span{height:24px}
#mg-rail [data-picked=true]{outline:2px solid var(--ink);outline-offset:1px}
#lab .mg-controls summary{cursor:pointer;color:var(--accent);font-weight:600}
</style>
<div class="mg-presets">${Object.entries(presets).map(([id,name]) =>
  `<button type="button" data-scenario="${id}">${name}</button>`).join('')}</div>
<div class="workspace">
  <section class="panel stack">
    <div class="row"><span class="eyebrow">預估完成時間 · 模擬</span><span class="muted" id="mg-limit"></span></div>
    <div class="row" aria-live="polite"><h2 class="metric" id="mg-action"></h2><strong id="mg-gain"></strong></div>
    <div class="mg-keys muted">${segments.map(([,name,color]) =>
      `<span><i style="background:${color}"></i>${name}</span>`).join('')}</div>
    <div class="mg-rows" id="mg-bars"></div>
    <div class="tip" id="mg-note"></div>
    <div><h3>還剩多少工作才值得搬？</h3><p id="mg-threshold" class="muted"></p></div>
    <div class="row"><h3>傳輸速率敏感度</h3><button type="button" id="mg-csv">匯出 80 筆 CSV</button></div>
    <div>
      <div id="mg-rail" aria-hidden="true"></div>
      <div class="row muted"><span>5 MB/s</span><span>400 MB/s</span></div>
    </div>
    <p class="muted" aria-live="polite" id="mg-sweep"></p>
  </section>
  <aside class="panel stack">
    <div class="row"><h2>任務條件</h2><button type="button" id="mg-reset">重設</button></div>
    <div class="mg-controls">${sliders.slice(0,7).map(slider).join('')}
      <details id="mg-assumptions"><summary>調整原機速度、停機與收益門檻</summary>
        <div class="mg-controls" style="margin-top:10px">${sliders.slice(7).map(slider).join('')}</div>
      </details>
    </div>
    <label><input type="checkbox" id="mg-compatible">允許且可相容地還原檢查點</label>
    <p class="muted" id="mg-summary"></p>
    <a href="https://jonathanttt.github.io/compute-lab-integration/">整合實驗 ↗</a>
  </aside>
</div>
<p class="muted" style="margin-top:14px">工作單位代表可重播的等量運算。此頁只比較成本，未傳送資料或搬移模型的 KV cache。</p>`;

const el = id => lab.querySelector('#mg-' + id);
function slider([id,name,min,max,step]) {
  return `<div><div class="row"><label for="mg-${id}">${name}</label><output id="mg-${id}-value" for="mg-${id}"></output></div>
    <input type="range" id="mg-${id}" min="${min}" max="${max}" step="${step}"></div>`;
}
const tones = { STAY:'var(--blue)', RESTART:'#bb9bfb', RESTORE:'var(--green)', INFEASIBLE:'var(--orange)' };
const buttons = [...lab.querySelectorAll('[data-scenario]')];
const tutorial = migrationLesson(choose);
let x;
function render() {
  const r = evaluate(x);
  const max = Math.max(...r.plans.map(p => p.total));
  for (const [id,,,,,unit] of sliders) {
    el(id).value = x[id];
    el(id + '-value').textContent = x[id] + ' ' + unit;
  }
  el('compatible').checked = x.compatible;
  for (const b of buttons) {
    const preset = {...baseline, ...scenarios[b.dataset.scenario]};
    b.setAttribute('aria-pressed', String(Object.keys(preset).every(k => x[k] === preset[k])));
  }
  el('limit').textContent = '期限 ' + x.deadline + ' 秒';
  el('action').textContent = modes[r.action];
  el('gain').textContent = r.savedSeconds === null ? '最快也要 ' + fmt(Math.min(...r.plans.map(p => p.total))) + ' 秒'
    : r.savedSeconds > 0 ? '比原機省 ' + fmt(r.savedSeconds) + ' 秒' : '不切換節點';
  el('bars').innerHTML = r.plans.map(p => {
    const parts = segments.filter(([k]) => p[k] > 0);
    return `<div class="mg-cost ${p.mode === r.action ? 'mg-chosen' : ''}">
      <div class="row"><strong>${modes[p.mode]} <small>${p.mode}</small></strong>
      <span class="mg-total ${p.meetsDeadline ? '' : 'mg-warn'}">${p.meetsDeadline ? '' : '逾時 · '}${fmt(p.total)} s</span></div>
      <div class="mg-track" aria-hidden="true">${parts.map(([k,,color]) =>
        `<span style="width:${100*p[k]/max}%;background:${color}"></span>`).join('')}</div>
      <div class="muted">${parts.map(([k,name]) => name + ' ' + fmt(p[k]) + ' s').join(' ＋ ')}</div>
    </div>`;
  }).join('') + (x.compatible ? '' : '<p class="muted">RESTORE 已排除，檢查點不可用。</p>');
  el('note').textContent = reasons[r.reason];
  el('summary').textContent = '原機每秒 ' + x.sourceRate + ' 單位。停機 ' + x.downtime +
    ' 秒、暖機 ' + x.warmup + ' 秒。最低節省 ' + x.minGain + ' 秒。假設各階段依序執行，無額外排隊。';
  const rows = sweep(x), groups = [];
  el('rail').innerHTML = rows.map(({action, goodputMBps}) => {
    if (groups.at(-1)?.action !== action) groups.push({action, from:goodputMBps});
    groups.at(-1).to = goodputMBps;
    return `<span data-picked="${goodputMBps === x.goodputMBps}" style="background:${tones[action]}"></span>`;
  }).join('');
  el('sweep').innerHTML = '固定其他條件，每 5 MB/s 取樣一次。框線標示目前速率。<br>' +
    groups.map(({action,from,to}) => `<span style="color:${tones[action]}">■</span> ${from === to ? from : from + '–' + to} MB/s · ${modes[action]}`).join('　');
  el('threshold').textContent = x.targetRate <= x.sourceRate
    ? '目的地不比原機快，剩餘工作再多也無法抵銷搬移成本。'
    : '只比較完成時間，固定其他條件時，' + r.plans.slice(1).map(p =>
      modes[p.mode] + '至少需要 ' + (Math.floor(Number(p.breakEven.toFixed(8))) + 1) + ' 個剩餘單位').join('，') +
      '才能快過原機。實際決策另看最低收益、冷卻與期限。';
  tutorial(x);
}
function choose(name) { x = {...baseline, ...scenarios[name]}; render(); }
for (const b of buttons) b.onclick = () => choose(b.dataset.scenario);
for (const [id] of sliders) el(id).oninput = e => { x[id] = e.target.valueAsNumber; render(); };
el('compatible').onchange = e => { x.compatible = e.target.checked; render(); };
el('reset').onclick = () => choose('normal');
el('csv').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv(x)], {type:'text/csv;charset=utf-8'}));
  link.download = 'migration-sensitivity.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
choose('normal');
