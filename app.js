'use strict';
/* 國考模擬測驗。題目都在 data/*.json，這裡不寫任何題目。
   S 是唯一的狀態，存在瀏覽器；身分證欄位不讀取、不儲存。 */
const TITLE = '藥師國考模擬測驗';
const DISCLAIMER = '改寫題僅供練習，答案僅供參考';
const KEY = 'pharm-mock-exam-v1';
const WAIT_MS = 2 * 60e3;        // 考前等候
const GATE_MS = 45 * 60e3;       // 正式模式：開考多久後才出現「結束作答」
const ZOOMS = [50, 100, 150, 200, 300, 400, 500];
const MARKS = { 1: '▲', 2: '●', 3: '■' };
const SEAT = { no: '10100001', at: 'A01', name: '應考人' };
const L = ['A', 'B', 'C', 'D'];

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), dlg = $('#dlg');
let subjects = [], practiceRaw = [], banks = {}, paper = null, drill = null;
const blank = () => ({ view: 'select', sel: { subj: 'ph4', kind: 'past', exam: '', end: 'formal' }, waitUntil: 0, startAt: 0, endAt: 0,
  main: fresh(), drill: fresh(), onlyWrong: false });
function fresh() { return { ans: {}, mark: {}, zoom: {}, cur: 1 }; }
let S = blank();

/* ---------- 工具 ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 只還原 <sup>、<sub>，其他「<」都當內文
const rich = s => esc(s).replace(/&lt;(\/?su[pb])&gt;/g, '<$1>');
const examName = e => { const [y, n] = e.split('-'); return `${y} 年第${n === '1' ? '一' : '二'}次`; };
const hms = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return [t / 3600, t / 60 % 60, t % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':'); };
const subj = () => subjects.find(s => s.key === S.sel.subj) || subjects[0];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* 存不了就只留在本頁 */ } };
const go = view => { S.view = view; save(); render(); scrollTo(0, 0); };
const I = {
  up: '<rect width="16" height="16" fill="#111"/><path d="M8 2 13 8H10v5H6V8H3z" fill="#fff"/>',
  dn: '<rect width="16" height="16" fill="#111"/><path d="M8 14 3 8H6V3h4v5h3z" fill="#fff"/>',
  x: '<path d="M1 1h14v14H1z" fill="none" stroke="#111" stroke-width="2"/><path d="m5 6 7 7m0-7-7 7" stroke="#111" stroke-width="2"/>',
  li: '<path d="M1 1h14v14H1zM4 5h8M4 8h8" fill="none" stroke="#111" stroke-width="2"/>',
  ok: '<path d="M1 1h14v14H1z" fill="none" stroke="#111" stroke-width="2"/><path d="m4 8 3 4 6-10" fill="none" stroke="#fff" stroke-width="2.4"/>',
  pen: '<path d="m1 15 1-5 9-9 4 4-9 9z" fill="#111"/>',
};
const btn = (act, text, icon, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${icon ? `<svg viewBox="0 0 16 16" aria-hidden="true">${I[icon]}</svg>` : ''}${text}</button>`;

/* ---------- 題目與試卷 ---------- */
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }
async function loadBank(key) {
  if (!banks[key]) { const d = await getJSON(subjects.find(s => s.key === key).file); banks[key] = Array.isArray(d) ? d : d.questions; }
  return banks[key];
}
// 題庫一題 → 試卷一題；有改寫版就用改寫版作答與計分
const toItem = q => ({ raw: q, stem: (q.revised || q).stem, opts: (q.revised || q).opts, ans: (q.revised || q).ans || [],
  img: q.img, group: q.group, free: !!q.void && !q.revised, note: q.current_note || '', official: q.official_note || '', tag: q.revised ? q.exam_tag : '', from: q.revised ? `${examName(q.exam)}第 ${q.no} 題` : '' });
// 同一題組放同一頁
function makePaper(items, pts) {
  const pages = [];
  items.forEach((it, i) => {
    it.n = i + 1;
    const last = pages.at(-1);
    if (it.group && last && last[0].group === it.group) last.push(it); else pages.push([it]);
    it.p = pages.length - 1;
  });
  return { items, pages, pts };
}
async function openPaper() {
  const s = subj(), bank = await loadBank(s.key);
  const qs = bank.filter(q => q.exam === S.sel.exam).sort((a, b) => a.no - b.no);
  if (!qs.length) throw new Error('找不到這一回的題目');
  paper = makePaper(qs.map(toItem), 100 / qs.length);
}
const inDrill = () => S.view === 'practice' || S.view === 'pbrowse';
const T = () => inDrill() ? S.drill : S.main;           // 目前作答紀錄
const P = () => inDrill() ? drill : paper;              // 目前試卷
const done = () => P().items.filter(q => T().ans[q.n]).length;
const isRight = q => q.free || q.ans.includes(S.main.ans[q.n]);
function score() {
  const right = paper.items.filter(isRight).length;
  const empty = paper.items.filter(q => !S.main.ans[q.n] && !isRight(q)).length;
  return { all: paper.items.length, right, empty, wrong: paper.items.length - right - empty, pts: (right * paper.pts).toFixed(2) };
}
const canEnd = () => S.sel.end === 'free' || Date.now() - S.startAt >= GATE_MS;
const paperName = () => `${examName(S.sel.exam)}藥師考試考古題`;

/* ---------- 共用版面 ---------- */
const portal = (body, after = '') => `<div class="portal"><div class="bg"><svg viewBox="0 0 900 85" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H900V85H560Q160 75 0 4z" fill="#fcf7c8"/><path d="M60 0H900V85H540Q210 80 60 0z" fill="#faef8e"/><path d="M480 48Q640 44 700 0h30Q640 42 480 48z" fill="#fdf9d6"/></svg></div>
<div class="in"><header><p>非官方練習</p><h1>${TITLE}</h1></header><div class="card">${body}</div>${after}</div></div>`;

function head(buttons, mode) {
  const n = P()?.items.length, d = n ? done() : 0;
  const time = `<span class="t ${mode === 'wait' ? 'x' : ''}">${mode === 'wait' || inDrill() ? '離開考時間' : '賸餘時間'}：<b id="clock">00:00:00</b> <small>(含延長考試時間<b>0分鐘</b>)</small></span>`;
  return `<section class="head"><h2>考試名稱：<b>${paperName()}</b></h2>
<div class="a"><div class="f"><span>類科：藥師</span><span>姓名：${SEAT.name} 先生/女士</span><span>應試座位：${SEAT.at}</span><span>科目： ${inDrill() ? '練習科目A' : esc(subj().name)}</span></div><div class="hb" id="hb">${buttons}</div></div>
<div class="s"><span>座號：<b>${SEAT.no}</b></span>${mode === 'wait' ? '' : `<span>題數：<b>${n}</b></span><span>已作答題數：<b id="dn">${d}</b></span><span>未作答題數：<b id="un">${n - d}</b></span>`}${time}</div></section>`;
}
const headBtns = () => ({
  exam: btn('browse', '瀏覽作答情形', 'li') + (canEnd() ? btn('end', '結束作答', 'ok') : ''),
  browse: btn('resume', '繼續作答', 'pen') + (canEnd() ? btn('end', '結束作答', 'ok') : ''),
  practice: btn('browse', '瀏覽作答情形', 'li') + btn('leavePractice', '離開練習', 'ok'),
  pbrowse: btn('resume', '繼續作答', 'pen') + btn('leavePractice', '離開練習', 'ok'),
}[S.view] || '');

function grid(items, rows) {
  let h = '';
  for (let i = 0; i < items.length; i += 10) {
    const part = items.slice(i, i + 10), pad = '<td></td>'.repeat(10 - part.length);
    h += rows.map(r => `<tr class="${r.cls}"><td>${r.name}</td>${part.map(r.cell).join('')}${pad}</tr>`).join('');
  }
  return `<table class="grid"><tbody>${h}</tbody></table>`;
}

function question(q, review) {
  const t = T(), z = t.zoom[q.n] || 100, mine = t.ans[q.n];
  const tag = k => !review ? '' : q.ans.includes(k) || q.free ? '<b class="ok">✓ 正確答案</b>' : k === mine ? '<b class="no">✕ 你的答案</b>' : '';
  return `<section class="q" id="q${q.n}"><h3>第 <b>${q.n}</b> 題 (${+P().pts.toFixed(2)}分) <span class="zm" data-n="${q.n}"><button type="button" data-z="1" class="${z === 500 ? 'off' : ''}">放大</button><button type="button" data-z="0">還原</button><button type="button" data-z="-1" class="${z === 50 ? 'off' : ''}">縮小</button><span>(顯示比例:<span class="zv">${z}</span>%)</span></span></h3>
<div class="qb"><div class="zb" style="zoom:${z / 100}"><p class="stem">${rich(q.stem)}${q.tag ? `<i>${esc(q.tag)}</i>` : ''}</p>
${q.img ? `<img src="images/${q.img.split('/').map(encodeURIComponent).join('/')}" alt="第 ${q.n} 題附圖">` : ''}
<div ${review ? 'inert' : ''} role="radiogroup" aria-label="第 ${q.n} 題選項">${L.map(k => `<label class="op"><input type="radio" name="a${q.n}" value="${k}" data-n="${q.n}" ${mine === k ? 'checked' : ''}><span>(${k})</span><div>${rich(q.opts[k])}${tag(k)}</div></label>`).join('')}</div></div></div>
${review ? (q.official ? box('送分／更正答案說明', lines(q.official)) : '') + (q.from ? rewrite(q) : '') + (q.note ? box('現行建議註記', lines(q.note)) : '') : ''}</section>`;
}
const box = (title, body) => `<div class="rw"><h4>${title}</h4><div>${body}</div></div>`;
const lines = s => s.split('\n').map(x => `<p>${rich(x)}</p>`).join('');
// 答案已修改的題目，answer_note 已含考選部答案、修改後答案、原因與來源，不再重複列原答案和改寫原因
const rewrite = ({ raw, from }) => box(raw.answer_changed ? '改寫說明（答案已修改）' : '改寫說明', `<p>原題出處：${from}</p><p>原本的題目：${rich(raw.stem)}</p>${L.map(k => `<p>(${k}) ${rich(raw.opts[k])}</p>`).join('')}${raw.answer_changed ? lines(raw.answer_note) : `<p>原答案：${raw.void ? '一律給分' : raw.ans.map(a => `(${a})`).join('、')}</p><p>改寫原因：${rich(raw.rewrite_reason || '')}</p>`}<p class="dis">${DISCLAIMER}</p>`);

function paperView(review) {
  const t = T(), page = P().pages[P().items[t.cur - 1].p], m = t.mark[t.cur] || 0;
  const nav = b => `<div class="nav ${b}">${btn('prev', '上一題', 'up')}${btn('next', '下一題', 'dn')}${review ? '' : btn('clear', '取消作答', 'x')}</div>`;
  return `<div class="paper ${review ? 'rv' : ''}"><div class="tools">${nav('')}${review ? '' : `<div class="mk"><div role="radiogroup" aria-label="輔助作答註記"><span>輔助作答註記</span>${[1, 2, 3, 0].map(v => `<label><input type="radio" name="mark" value="${v}" ${m == v ? 'checked' : ''}>${v ? `<span class="m${v}" aria-label="${['', '黃色三角', '紅色圓形', '藍色方形'][v]}">${MARKS[v]}</span>` : '不註記'}</label>`).join('')}</div><p>本科目測驗試題為單一選擇題，請就各選項中選出一個正確或最適當的答案，複選作答者，該題不予計分！</p></div>`}
<div class="jump">目前在第 <select id="jump" aria-label="跳到題號">${P().items.map(q => `<option ${q.n === t.cur ? 'selected' : ''}>${q.n}</option>`).join('')}</select> 題</div></div>
${page.length > 1 ? `<div class="grp">情況題，共 ${page.length} 題(${page.map(q => `<a href="#q${q.n}" data-to="${q.n}">${q.n}</a>`).join('、')})</div>` : ''}
${page.map(q => question(q, review)).join('')}${nav('b')}</div>`;
}
const browseView = () => grid(P().items, [
  { name: '題號', cls: 'h', cell: q => { const m = T().mark[q.n]; return `<td>${m ? `<span class="m${m}">${MARKS[m]}</span>` : ''}<button type="button" data-go="${q.n}">[${q.n}]</button></td>`; } },
  { name: '答案', cls: 'y', cell: q => T().ans[q.n] ? `<td>${T().ans[q.n]}</td>` : '<td class="e"></td>' },
]) + '<p class="note">注意事項: 1.上方顯示所有題目之題號及作答答案　2.若為<b class="r">紅色</b>底色代表尚未作答</p>';

const confirmView = (text, yes) => portal(`<div class="ask c"><p>注意：結束作答視同繳卷</p><p>${text}</p>${btn(yes, '確定', '', 'wide g')} ${btn('resume', '取消', '', 'wide g')}</div>`);
const shown = () => S.onlyWrong ? paper.items.filter(q => !isRight(q)) : paper.items;

/* ---------- 各頁 ---------- */
const VIEWS = {
  select() {
    const s = subj(), r = (name, v, on, text, off) => `<label class="${off ? 'off' : ''}"><input type="radio" name="${name}" value="${v}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}>${text}</label>`;
    const stages = [...new Set(subjects.map(x => x.stage))];
    return portal(`<form id="sel">${stages.map((g, i) => `<div class="sel" ${i < stages.length - 1 ? 'style="border:0"' : ''}><b>${stages.length > 1 ? g : ''}考科</b><div class="o">${subjects.filter(x => x.stage === g).map(x => r('subj', x.key, x === s, esc(x.short))).join('')}</div></div>`).join('')}
<div class="sel"><b>考試種類</b><div class="o v"><div class="row">${r('kind', 'past', true, '考古題')}<select name="exam" aria-label="考古題年份" ${s.count ? '' : 'disabled'}>${s.count ? '' : '<option>題庫建置中</option>'}${s.exams.map(e => `<option value="${e}" ${e === S.sel.exam ? 'selected' : ''}>${examName(e)}</option>`).join('')}</select></div>
${r('kind', 'mix', false, '模擬考：歷屆考題重組 <small>（製作中）</small>', true)}${r('kind', 'new', false, '模擬考：依歷屆題型新出的考題 <small>（製作中）</small>', true)}</div></div>
<div class="sel"><b>結束作答</b><div class="o v">${r('end', 'formal', S.sel.end !== 'free', '比照正式考試，開考 45 分鐘後才能結束')}${r('end', 'free', S.sel.end === 'free', '練習用，隨時可以結束')}</div></div>
<div class="c"><p class="tip">${s.count ? `${s.count} 題，考試時間 ${s.minutes} 分鐘` : `${esc(s.name)}題庫建置中，尚未開放`}</p><p class="dis">${DISCLAIMER}</p>${btn('toLogin', '確定', '', 'wide').replace('data-act', `${s.count ? '' : 'disabled '}data-act`)}</div></form>`);
  },
  login: () => portal(`<ol class="rules"><li><b class="r">考試前三分鐘方可登入系統</b>，請靜候說明。</li><li>請於每節考試預備鈴聲響後，依座號就座。</li><li>就定位後，請仔細核對<b class="r">應試座位</b>是否一致。</li><li>請將身分證件放置於指定位置，俾利查驗。</li></ol>
<p class="code">試場代碼:001</p><form id="login"><div class="idrow"><label for="sid">請輸入您的國民身分證統一編號:</label><input id="sid" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false">${btn('toCheck', '送出', '', 'wide')}</div><p class="warn">本次為模擬系統，不需填寫正式身分證字號</p></form>
<div class="kb"><div>${[...'1234567890'].map(k => `<button type="button" data-key="${k}">${k}</button>`).join('')}<button type="button" class="bs" data-key="back" aria-label="刪除一字">←</button></div>${['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ'].map(r => `<div>${[...r].map(k => `<button type="button" data-key="${k}">${k}</button>`).join('')}</div>`).join('')}</div>`),
  check: () => portal(`<dl class="info"><dt>考試名稱：</dt><dd>${paperName()}</dd><div class="sp"></div><dt>類科：</dt><dd>藥師</dd><dt>科目：</dt><dd>${esc(subj().name)}</dd><dt>姓名：</dt><dd>${SEAT.name} 先生/女士</dd><dt>座號：</dt><dd class="row">${SEAT.no}<span>應試座位：${SEAT.at}</span></dd></dl><p class="c">${btn('toScore', '確定', '', 'wide')} ${btn('home', '取消', '', 'wide')}</p>`,
    subj().calc ? '' : '<p class="calc">🚫 本節禁止使用電子計算器</p>'),
  score: () => { const yn = n => `<span><label>是<input type="radio" name="${n}"></label><label>否<input type="radio" name="${n}" checked></label></span>`;
    return portal(`<div class="sco"><div>是否於每節考試結束後，顯示該節成績?</div>${yn('s1')}<div>當次考試結束後，顯示各科成績?</div>${yn('s2')}</div><div class="c"><p class="sm"><b class="r">提醒您!</b></p><p class="sm">*1.如果選擇不顯示考試成績，事後不得要求提供!</p><p class="sm">*2.正式考試成績將以榜示後之成績通知為準!</p>${btn('toWait', '確定', '', 'wide')}</div>`,
      '<p class="big">【本頁僅供體驗流程，選「是」或「否」都不影響本模擬系統，交卷後一律顯示成績】</p>'); },
  wait: () => head('', 'wait') + `<div class="wait"><div class="pr">${S.sel.end === 'free' ? btn('startNow', '直接開始考試') + ' ' : ''}${btn('practice', '進入練習', 'pen')}</div><div class="m"><p class="c">歡迎參加模擬測驗!</p><ol><li>一、考試開始前，應考人可進行「模擬作答練習」，或瀏覽「<button type="button" class="lk" data-act="rules">試場規則</button>」，或「靜候考試開始」。</li><li>二、考試開始時，系統將自動切換應考人電腦進入應試畫面。</li></ol><p class="c">預祝您考試順利!金榜題名!</p></div><div class="pr">${btn('practice', '進入練習', 'pen')}</div></div>`,
  practice: () => head(headBtns()) + paperView(false),
  pbrowse: () => head(headBtns()) + browseView(),
  exam: () => head(headBtns()) + paperView(false),
  browse: () => head(headBtns()) + browseView(),
  end1: () => confirmView('是否結束本次應考？', 'end2'),
  end2: () => confirmView('再次確認是否結束本次應考？', 'submit'),
  result() {
    const r = score();
    return `<div class="res"><h1>${TITLE}</h1><table class="p"><tr><td>姓名</td><td>${SEAT.name}</td></tr><tr><td>考試名稱</td><td>${examName(S.sel.exam)}考古題</td></tr><tr><td>類科</td><td>藥師</td></tr><tr><td>科目</td><td>${esc(subj().name)}</td></tr><tr><td>座號</td><td>${SEAT.no}</td></tr></table>
<table class="n"><tr><th>總題數</th><th>答對題數</th><th>答錯題數</th><th>未作答題數</th><th>應試結果</th></tr><tr><td>${r.all}</td><td>${r.right}</td><td>${r.wrong}</td><td>${r.empty}</td><td>${r.pts} 分</td></tr></table><div class="c"><p>本節考試結束！</p>${btn('review', '檢討試題', 'li')}</div></div>`;
  },
  review() {
    const r = score(), items = shown();
    return head(btn('filter', S.onlyWrong ? '顯示全部題目' : '只看答錯題', 'li') + btn('home', '離開', 'ok')) + (items.length ? grid(items, [
      { name: '題號', cls: 'h', cell: q => `<td><button type="button" data-go="${q.n}">[${q.n}]</button>${q.from ? '<i>改</i>' : q.note ? '<i class="nt">註</i>' : ''}</td>` },
      { name: '作答', cls: 'y', cell: q => { const a = S.main.ans[q.n] || ''; return `<td class="${isRight(q) ? '' : 'e'}">${a}${a && !isRight(q) ? ' ✕' : ''}</td>`; } },
      { name: '正解', cls: 'k', cell: q => `<td>${q.free ? '給分' : q.ans.join('、')}</td>` },
    ]) : '<p class="load">沒有答錯的題目</p>') + `<p class="note">答對 <b>${r.right}</b> 題　答錯 <b>${r.wrong}</b> 題　未作答 <b>${r.empty}</b> 題　得分 <b>${r.pts}</b>　｜　<b class="r">紅色</b>底色代表答錯（✕）或未作答　｜　題號旁「改」代表改寫題，「註」代表有現行建議註記　｜　點題號可看題目</p>`;
  },
  one: () => head(btn('review', '回檢討總覽', 'li')) + paperView(true),
};

function render() {
  app.innerHTML = VIEWS[S.view]();
  const busy = ['wait', 'practice', 'pbrowse', 'exam', 'browse', 'end1', 'end2'].includes(S.view);
  $('#foot').innerHTML = '非官方模擬，與考選部無關' + (busy ? '<br><button type="button" data-act="quit">放棄這次模擬，回選擇頁</button>' : '');
  tick();
}
/* ---------- 計時 ---------- */
const waiting = () => ['wait', 'practice', 'pbrowse'].includes(S.view);
const testing = () => ['exam', 'browse', 'end1', 'end2'].includes(S.view);
function tick() {
  const now = Date.now(), c = $('#clock');
  if (waiting()) { if (now >= S.waitUntil) return start(); if (c) c.textContent = hms(S.waitUntil - now); }
  else if (testing()) {
    if (now >= S.endAt) return submit();
    if (c) c.textContent = hms(S.endAt - now);
    const hb = $('#hb'); if (hb && canEnd() && !$('[data-act=end]', hb)) hb.innerHTML = headBtns();
  }
}
function start() { S.startAt = Date.now(); S.endAt = S.startAt + subj().minutes * 60e3; S.main = fresh(); if (dlg.open) dlg.close(); go('exam'); }
function submit() { S.main.cur = 1; S.onlyWrong = false; if (dlg.open) dlg.close(); go('result'); }

/* ---------- 操作 ---------- */
function moveTo(n, view) { T().cur = n; const p = P().items[n - 1]; go(view || S.view); if (P().pages[p.p][0].n !== n) $('#q' + n)?.scrollIntoView(); }
function step(d) {
  const page = P().items[T().cur - 1].p, ok = S.view === 'one' && S.onlyWrong ? new Set(shown().map(q => q.p)) : null;
  for (let i = page + d; i >= 0 && i < P().pages.length; i += d) if (!ok || ok.has(i)) { T().cur = P().pages[i][0].n; return go(S.view); }
}
function counts() { const d = done(); $('#dn').textContent = d; $('#un').textContent = P().items.length - d; }
function setCur(n) { T().cur = n; $('#jump').value = n; }
const ask = html => { dlg.innerHTML = html; dlg.showModal(); };
const ACT = {
  home: () => { const sel = S.sel; S = blank(); S.sel = sel; paper = null; go('select'); },
  toLogin: () => go('login'), toCheck: () => go('check'), toScore: () => go('score'),
  async toWait() {
    app.innerHTML = '<p class="load">試題載入中…</p>';
    try { await openPaper(); } catch (e) { console.error(e); app.innerHTML = `<div class="load"><p>試題載入失敗，請檢查網路後再試一次。</p>${btn('toWait', '重試')} ${btn('home', '回選擇頁')}</div>`; return; }
    S.waitUntil = Date.now() + WAIT_MS; S.main = fresh(); S.drill = fresh(); go('wait');
  },
  startNow: start,
  practice: () => go('practice'), leavePractice: () => go('wait'),
  browse: () => go(inDrill() ? 'pbrowse' : 'browse'), resume: () => go(inDrill() ? 'practice' : 'exam'),
  end: () => go('end1'), end2: () => go('end2'), submit,
  review: () => go('review'), filter: () => { S.onlyWrong = !S.onlyWrong; go('review'); },
  prev: () => step(-1), next: () => step(1),
  clear() { const n = T().cur; delete T().ans[n]; document.querySelectorAll(`input[name=a${n}]`).forEach(i => { i.checked = false; }); counts(); save(); },
  rules: () => ask(`<h2>試場規則（本模擬系統）</h2><ol><li>倒數結束後自動進入應試畫面，考試時間 ${subj().minutes} 分鐘。</li><li>${S.sel.end === 'free' ? '本次為練習用，隨時可以結束作答。' : '開考 45 分鐘後才會出現「結束作答」。'}</li><li>時間到會自動交卷。</li><li>${subj().calc ? '本節可以使用電子計算器。' : '本節禁止使用電子計算器。'}</li><li>這裡只說明模擬系統的操作；正式試場規則以考選部公告為準。</li></ol><div class="c">${btn('close', '關閉')}</div>`),
  quit: () => ask(`<h2>放棄這次模擬？</h2><p>作答紀錄會清除，不會顯示成績。</p><div class="c">${btn('quitYes', '放棄')}${btn('close', '繼續模擬')}</div>`),
  quitYes: () => { dlg.close(); ACT.home(); }, close: () => dlg.close(),
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-go],[data-to],[data-key],[data-z]'); if (!el) return;
  const d = el.dataset;
  if (d.act) ACT[d.act]();
  else if (d.go) moveTo(+d.go, { browse: 'exam', pbrowse: 'practice', review: 'one' }[S.view]);
  else if (d.to) { e.preventDefault(); setCur(+d.to); save(); $('#q' + d.to).scrollIntoView(); }
  else if (d.key) { const i = $('#sid'); i.value = d.key === 'back' ? i.value.slice(0, -1) : (i.value + d.key).slice(0, 10); i.setSelectionRange(10, 10); }
  else if (d.z) {
    const n = el.parentNode.dataset.n, i = ZOOMS.indexOf(T().zoom[n] || 100), z = d.z === '0' ? 100 : ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + +d.z))];
    T().zoom[n] = z; save(); const q = $('#q' + n);
    $('.zb', q).style.zoom = z / 100; $('.zv', q).textContent = z;
    $('[data-z="1"]', q).classList.toggle('off', z === 500); $('[data-z="-1"]', q).classList.toggle('off', z === 50);
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.closest('#sel')) {
    S.sel[t.name] = t.value;
    if (!subj().exams.includes(S.sel.exam)) S.sel.exam = subj().exams[0] || '';
    save(); if (t.name === 'subj') { render(); $('input[name=subj]:checked').focus(); }
  }
  else if (t.name === 'mark') { P().pages[P().items[T().cur - 1].p].forEach(q => { if (+t.value) T().mark[q.n] = +t.value; else delete T().mark[q.n]; }); save(); }
  else if (t.id === 'jump') moveTo(+t.value);
  else if (t.dataset.n) { T().ans[t.dataset.n] = t.value; setCur(+t.dataset.n); counts(); save(); }
});
document.addEventListener('input', e => { if (e.target.id === 'sid') { const p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase(); e.target.setSelectionRange(p, p); } });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'login') go('check'); });

/* ---------- 啟動：重新整理或版本更新後接續原本的作答 ---------- */
async function boot(kept) {
  try {
    [subjects, practiceRaw] = await Promise.all([getJSON('data/subjects.json'), getJSON('data/practice.json')]);
    drill = makePaper(practiceRaw.map(q => ({ ...q, ans: [] })), 2.5);
    let old = kept?.view ? kept : null;
    if (!old) try { old = JSON.parse(localStorage.getItem(KEY)); } catch { /* 沒有紀錄 */ }
    if (old && VIEWS[old.view] && subjects.some(s => s.key === old.sel?.subj)) S = { ...blank(), ...old };
    if (!subj().exams.includes(S.sel.exam)) { S.sel.exam = subj().exams[0] || ''; S.view = 'select'; }
    if (!['select', 'login', 'check', 'score'].includes(S.view)) await openPaper();
    render(); setInterval(tick, 250);
  } catch (e) { console.error(e); app.innerHTML = '<p class="load">載入失敗，請重新整理頁面。</p>'; }
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => S);
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
