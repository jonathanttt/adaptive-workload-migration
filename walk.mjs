import { teach } from "./teach.mjs";
import { baseline, scenarios } from "./migration.mjs";
import { timeline, position } from "./timeline.mjs";

const css = `
.mgw{display:grid;gap:13px;color:#f6ffff;font-variant-numeric:tabular-nums;font-size:14px}
.mgw .mgw-flex{display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap}
.mgw .mgw-box{border:1px solid #ffffff33;padding:11px;border-radius:10px;background:#ffffff0b}
.mgw .mgw-muted{color:#c7dfe2;font-size:13px}
.mgw .mgw-accent{color:#79f2cd}
.mgw .mgw-alert{color:#ffbf89}
.mgw .mgw-bar{display:flex;position:relative;height:12px;border-radius:7px;overflow:hidden;background:#ffffff20;margin-top:6px}
.mgw .mgw-bar i{display:block;flex-shrink:0;height:100%;background:#6be6c6}
.mgw .mgw-bar i[data-part=warmup],.mgw .mgw-bar i[data-part=pause]{background:#bfa6ec}
.mgw .mgw-bar i[data-part=replay]{background:#91b9ff}
.mgw .mgw-bar i[data-part=transfer]{background:#ffb36a}
.mgw .mgw-bar mark{position:absolute;top:0;bottom:0;width:2px;border:0;background:white;transform:translateX(-1px)}
.mgw .mgw-end{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center}
.mgw .mgw-arrow{position:relative;height:2px;background:repeating-linear-gradient(to right,#8badb2 0 6px,transparent 6px 10px)}
.mgw .mgw-arrow i{position:absolute;width:14px;height:14px;border-radius:4px;background:#ffbd7a;border:2px solid white;top:1px;transform:translate(-50%,-50%);box-shadow:0 0 0 5px #ffbb7933}
.mgw .mgw-final{text-align:center;border:1px solid #63ecbf66;border-radius:10px;padding:10px;background:#6be6c611}
.mgw .mgw-final b{font-size:21px;display:block}
.mgw .mgw-final.mgw-alert{border-color:#ffbf8955;background:#ffbf8911}
@media(max-width:500px){.mgw{font-size:13px}.mgw .mgw-muted{font-size:12px}.mgw .mgw-box{padding:9px}}
`;
const titles = {STAY:"留在原機",RESTART:"從頭重算",RESTORE:"搬移檢查點",INFEASIBLE:"都會逾時"};
const phases = {pause:"停機",transfer:"搬檔案",warmup:"暖機",replay:"重算",compute:"做剩下的",done:"完成"};
const examples = {
  normal:["一般","原機做到一半，有一台更快的電腦空出來了。檢查點是儲存進度的檔案，帶過去就能接著做。"],
  slowLink:["網路變慢","傳檔速度從每秒 100 MB 降到 10 MB。新機還是一樣快，但光搬 800 MB 的進度檔就得等 80 秒。"],
  early:["剛開始","目前只做好 100 個單位。這麼少的工作，換一台快電腦從頭做，會比帶著進度檔過去更快嗎？"],
  late:["快做完了","只剩 400 個單位，原機再做 10 秒就好。換機之前先算一下停機、搬檔和暖機要多久。"],
  cooldown:["冷卻中","系統為了避免反覆換機，還有 12 秒的冷卻期。只要原機能準時做完，這次就先留著。"],
  urgent:["只剩 45 秒","同樣還在冷卻，但期限只剩 45 秒。原機要做 60 秒，這次可以為了趕上期限破例換機。"],
  impossible:["只剩 30 秒","把期限縮到 30 秒。最快的電腦仍然得花時間準備，這批工作來得及嗎？"],
};
const fmt = n => Number(n.toFixed(2)).toString();
const sec = n => fmt(n) + " 秒";
const wrap = html => '<div class="mgw">' + html + '</div>';
const line = (left,right) => `<div class="mgw-flex"><b>${left}</b><span>${right}</span></div>`;
const fill = (n,total) => (100*n/total) + "%";

function original(x,stay) {
  const work = x.completed + x.remaining;
  return {
    title:"如果留在原機",
    text:`剩下 ${x.remaining} 個工作單位，原機每秒做 ${x.sourceRate} 個，還要 ${sec(stay.total)}。已經花掉的時間不用再加一次。`,
    html:wrap(
      line("目前進度",x.completed+" / "+work) +
      `<div class="mgw-box">
        <div class="mgw-flex"><span class="mgw-muted">已完成 ${x.completed}</span><span class="mgw-accent">還剩 ${x.remaining}</span></div>
        <div class="mgw-bar"><i data-part="replay" style="width:${fill(x.completed,work)}"></i><i class="mgw-progress"></i></div>
      </div>
      <div class="mgw-flex"><b>留在原機</b><span class="mgw-count"></span></div>
      <div class="mgw-muted">藍色是原有進度，綠色是從現在繼續做的部分。</div>`),
    duration:3100,
    tick(root,p) {
      const t = Math.min(1,p / 0.83);
      root.querySelector(".mgw-progress").style.width = fill(t*x.remaining,work);
      root.querySelector(".mgw-count").textContent = sec(stay.total*t) + "　完成 " + (x.completed+Math.floor(t*x.remaining)) + " 個";
    }
  };
}

function alternatives(x,restart,restore) {
  const migrating = restore && restore.transfer > 0;
  return {
    title:"重算還是帶進度",
    text:`新機每秒做 ${x.targetRate} 個。已做的 ${x.completed} 個要花 ${sec(restart.replay)} 重算。` +
      (restore ? `若搬進度檔，${x.checkpointMB} MB ÷ ${x.goodputMBps} MB/s，傳檔要 ${sec(restore.transfer)}。` :
        "新機不能還原進度檔，換機只能從頭算。"),
    html:wrap(
      `<div class="mgw-box">${line("重算已做的工作",sec(restart.replay))}
        <div class="mgw-bar"><i data-part="replay"></i></div></div>` +
      (restore ? `<div class="mgw-box">${line("搬進度檔",sec(restore.transfer))}
        <div class="mgw-end"><span>原機</span><div class="mgw-arrow"><i></i></div><span>新機</span></div></div>` :
        '<div class="mgw-box mgw-alert">檢查點不可用，排除搬檔方案。</div>')+
      `<div class="mgw-muted">換機還要停機 ${sec(x.downtime)}、暖機 ${sec(x.warmup)}，再做完剩下的工作。</div>`),
    duration:3600,
    tick(root,p) {
      const t = Math.max(restart.replay, restore?.transfer ?? 0) * Math.min(1,p / 0.82);
      root.querySelector("[data-part=replay]").style.width = restart.replay ? fill(Math.min(t,restart.replay),restart.replay) : "0%";
      if (restore) root.querySelector(".mgw-arrow i").style.left = migrating ? fill(Math.min(t,restore.transfer),restore.transfer) : "100%";
    }
  };
}

function compare(x,rows,span) {
  return {
    title:"各自何時完成",
    text:"從現在開始計時，" + (x.deadline <= span ? "白線標出期限。" : "所有方案都趕得上期限。") +
      "紫色是停機與暖機，藍色是重算，" + (rows[2]?.transfer ? "橘色是傳檔，" : "") + "綠色是剩餘運算。",
    html:wrap(
      `<div class="mgw-flex"><b class="mgw-clock"></b><span>期限 ${sec(x.deadline)}</span></div>` +
      rows.map(r=>`<div class="mgw-lane">
        <div class="mgw-flex"><b>${titles[r.mode]}</b><span class="mgw-state"></span></div>
        <div class="mgw-bar">
          ${r.segments.map(s=>`<i data-part="${s.key}"></i>`).join("")}
          ${x.deadline<=span ? `<mark style="left:${fill(x.deadline,span)}"></mark>` : ""}
        </div>
      </div>`).join("")),
    duration:4300,
    tick(root,p) {
      const now = span * Math.min(1, p/0.83);
      root.querySelector(".mgw-clock").textContent = "經過 " + sec(now);
      root.querySelectorAll(".mgw-lane").forEach((lane,i) => {
        const r = rows[i], {phase,elapsed} = position(r,now);
        const state = lane.querySelector(".mgw-state");
        state.textContent = phases[phase] + "　" + sec(elapsed);
        state.className = "mgw-state " + (elapsed > x.deadline ? "mgw-alert" : phase==="done" ? "mgw-accent" : "");
        lane.querySelectorAll("i").forEach((part,j)=>{
          const s = r.segments[j];
          part.style.width = fill(Math.max(0,Math.min(s.duration,elapsed-s.start)),span);
        });
      });
    }
  };
}

function recommendation(x, rows, result) {
  const fastest = rows.find(p=>p.mode===result.fastest);
  const chosen = rows.find(p=>p.mode===result.action);
  const gain = rows[0].total - fastest.total;
  const reasons = {
    LOCAL_FASTEST:"留在原機已經最快，搬過去省不了時間。",
    GAIN:`換機省下 ${sec(gain)}，達到至少省 ${sec(x.minGain)} 的門檻，值得移動。`,
    SMALL_GAIN:`${titles[fastest.mode]}只省 ${sec(gain)}，低於至少省 ${sec(x.minGain)} 的門檻。為了少折騰，留在原機。`,
    COOLDOWN:`換機雖然較快，但還在冷卻中。原機趕得上期限，這次不換。`,
    DEADLINE_RESCUE:`留在原機要 ${sec(rows[0].total)}，超過 ${sec(x.deadline)} 的期限。換機可以趕上，允許略過冷卻與最低收益門檻。`,
    DEADLINE_MISS:`最快也需要 ${sec(fastest.total)}，比期限晚 ${sec(fastest.total - x.deadline)}。需要延長期限或減少工作量。`,
  };
  return {
    title:"這次怎麼選",
    text:reasons[result.reason],
    html:wrap(rows.map(r=>`<div class="mgw-flex">
          <b class="${r.mode===result.action?"mgw-accent":""}">${titles[r.mode]}${r.mode===result.action?" ✓":""}</b>
          <span class="${r.meetsDeadline?"":"mgw-alert"}">${sec(r.total)} · ${r.meetsDeadline?"準時":"逾時"}</span>
        </div>`).join("") +
      `<div class="mgw-final ${chosen?"mgw-accent":"mgw-alert"}">
          <b>${titles[result.action]}</b>
          ${chosen ? "從現在起還要 "+sec(chosen.total) : "距離期限只剩 "+sec(x.deadline)}
        </div>
        <div class="mgw-muted">只模擬時間，不會傳送檔案或搬移模型。</div>`),
    duration:2700,
    tick(root,p) {
      const card = root.querySelector(".mgw-final");
      card.style.opacity = Math.min(1,0.3 + p*2);
      card.style.transform = "translateY(" + (Math.max(0,1-3*p) * 12) + "px)";
    }
  };
}

export function migrationLesson(choose) {
  const player = teach({title:"把停機、重算和傳檔時間都算進去", css});
  const cases = Object.entries(examples).map(([id,[label]])=>({id,label,select:()=>choose(id)}));
  return input => {
    const x = { ...input };
    const {result,rows,span} = timeline(x);
    const active = Object.keys(examples).find(id => Object.entries({...baseline,...scenarios[id]})
      .every(([key,v])=>v===x[key])) ?? "";
    player.show({
      cases, active,
      intro:examples[active]?.[1] ?? `你調整了任務。還剩 ${x.remaining} 個單位、期限 ${sec(x.deadline)}。用相同起點比較留在原機、重算` +
        (x.compatible ? "和搬進度檔。" : "這兩個方案，檢查點還原已停用。"),
      steps:[original(x,rows[0]), alternatives(x,rows[1],rows[2]), compare(x,rows,span), recommendation(x,rows,result)],
    });
  };
}
