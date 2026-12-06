import { db } from './db.js';

// 間隔複習：stage 1→隔 1 天、2→3 天、3→7 天、4→14 天、5→30 天
const INTERVALS = [0, 1, 3, 7, 14, 30];
const MASTERED_STAGE = 4;
const MAX_REVIEWS_PER_SESSION = 60;

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayStr(d); };
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const S = {
  index: [],          // 詞庫清單
  dict: 'junior-basic',
  newPerDay: 10,
  words: [],          // 目前詞庫：[英文, 中文, 音標]
  prog: new Map(),    // 單字 → 進度紀錄
  days: new Map(),    // 日期 → 當日紀錄
  session: null,
};

function today() {
  const date = dayStr();
  let rec = S.days.get(date);
  if (!rec) {
    rec = { date, typed: 0, correct: 0, wrong: 0, reviewed: 0, newByDict: {}, ms: 0 };
    S.days.set(date, rec);
  }
  return rec;
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- 載入 ----------

async function loadDict(id) {
  const [words, recs] = await Promise.all([
    fetch(`dicts/${id}.json`).then((r) => { if (!r.ok) throw new Error('詞庫載入失敗'); return r.json(); }),
    db.progressOf(id),
  ]);
  S.dict = id;
  S.words = words;
  S.prog = new Map(recs.map((r) => [r.word, r]));
}

async function loadAll() {
  S.index = await fetch('dicts/index.json').then((r) => r.json());
  S.newPerDay = await db.getSetting('newPerDay', 10);
  let dict = await db.getSetting('dict', 'junior-basic');
  if (!S.index.some((d) => d.id === dict)) dict = S.index[0].id;
  S.days = new Map((await db.days()).map((d) => [d.date, d]));
  await loadDict(dict);
}

// ---------- 畫面切換 ----------

function show(name) {
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== `view-${name}`;
  const inTabs = ['home', 'stats', 'settings'].includes(name);
  $('tabs').hidden = !inTabs;
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.view === name);
  if (name === 'home') renderHome();
  if (name === 'stats') renderStats();
  if (name === 'settings') renderSettings();
}

// ---------- 首頁 ----------

function counts() {
  const t = dayStr();
  let mastered = 0, learning = 0, due = 0;
  for (const r of S.prog.values()) {
    if (r.stage >= MASTERED_STAGE) mastered++; else learning++;
    if (r.due <= t) due++;
  }
  const unseen = S.words.length - S.prog.size;
  const learnedToday = today().newByDict[S.dict] ?? 0;
  const newLeft = Math.min(unseen, Math.max(0, S.newPerDay - learnedToday));
  return { mastered, learning, due, unseen, newLeft };
}

function streak() {
  let n = 0;
  const d = new Date();
  if (!(S.days.get(dayStr(d))?.typed > 0)) d.setDate(d.getDate() - 1); // 今天還沒練不算斷
  while (S.days.get(dayStr(d))?.typed > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function renderHome() {
  const c = counts();
  const meta = S.index.find((d) => d.id === S.dict);
  const total = S.words.length || 1;
  $('home-dict').textContent = `${meta.name}・${S.words.length} 字`;
  const [bm, bl] = $('home-bar').children;
  bm.style.width = `${(c.mastered / total) * 100}%`;
  bl.style.width = `${(c.learning / total) * 100}%`;
  $('n-mastered').textContent = c.mastered;
  $('n-learning').textContent = c.learning;
  $('n-new').textContent = c.unseen;
  $('t-due').textContent = c.due;
  $('t-new').textContent = c.newLeft;
  $('t-done').textContent = today().typed;
  const st = streak();
  $('home-streak').textContent = st > 0 ? `連續 ${st} 天` : '';

  const todo = Math.min(c.due, MAX_REVIEWS_PER_SESSION) + c.newLeft;
  const start = $('btn-start');
  start.disabled = todo === 0;
  start.textContent = todo > 0 ? `開始練習（${todo} 個字）` : '今天的進度完成了';
  const more = $('btn-more');
  const extra = Math.min(S.newPerDay, c.unseen);
  more.hidden = !(todo === 0 && extra > 0);
  more.textContent = `再學 ${extra} 個新字`;
}

// ---------- 練習 ----------

function buildQueue(kind) {
  const t = dayStr();
  if (kind === 'drill') {
    return shuffle(weakWords().map((x) => ({ w: x.w, mode: 'drill', reveal: false })));
  }
  const queue = [];
  if (kind === 'daily') {
    const due = S.words.filter((w) => { const r = S.prog.get(w[0]); return r && r.due <= t; });
    due.sort((a, b) => (S.prog.get(a[0]).due < S.prog.get(b[0]).due ? -1 : 1));
    queue.push(...shuffle(due.slice(0, MAX_REVIEWS_PER_SESSION)).map((w) => ({ w, mode: 'review', reveal: false })));
  }
  const c = counts();
  const quota = kind === 'more' ? Math.min(S.newPerDay, c.unseen) : c.newLeft;
  const unseen = shuffle(S.words.filter((w) => !S.prog.has(w[0])));
  queue.push(...unseen.slice(0, quota).map((w) => ({ w, mode: 'new', reveal: true })));
  return queue;
}

function startSession(kind) {
  const queue = buildQueue(kind);
  if (!queue.length) return;
  S.session = { queue, cur: null, total: queue.length, done: 0, clean: 0, started: Date.now(), busy: false };
  show('practice');
  $('typer').focus(); // 在點擊事件內呼叫，手機才會叫出鍵盤
  nextItem();
}

function nextItem() {
  const s = S.session;
  s.cur = s.queue.shift();
  if (!s.cur) return finishSession(true);
  s.busy = false;
  $('typer').value = '';
  renderItem();
}

const TAGS = { new: '新字', review: '複習', drill: '常錯字' };

function renderItem() {
  const s = S.session, it = s.cur;
  const [name, trans, phone] = it.w;
  const typed = normalize($('typer').value, name);
  $('p-tag').textContent = it.recall ? '默寫' : it.retry ? '再一次' : TAGS[it.mode];
  $('p-count').textContent = `${s.done} / ${s.total}`;
  $('p-fill').style.width = `${(s.done / s.total) * 100}%`;

  const box = $('p-word');
  box.style.setProperty('--n', Math.max(name.length, 6));
  box.replaceChildren(...[...name].map((ch, i) => {
    const span = document.createElement('span');
    if (i < typed.length) { span.className = 'ok'; span.textContent = ch; }
    else if (it.reveal || !/[A-Za-z]/.test(ch)) { span.className = 'ghost'; span.textContent = ch; }
    else { span.className = 'blank'; span.textContent = ' '; }
    if (i === typed.length) span.classList.add('cursor');
    return span;
  }));
  $('p-phone').textContent = it.reveal && phone ? `/${phone}/` : '';
  $('p-trans').textContent = trans;
  $('btn-hint').hidden = it.reveal;
}

// 手機鍵盤選字後常會自動補空白、或打出彎引號，先整理再比對
function normalize(val, target) {
  val = val.replace(/[’‘]/g, "'");
  if (!target.includes(' ')) val = val.replace(/\s/g, '');
  return val;
}

function onType() {
  const s = S.session;
  if (!s || !s.cur || s.busy) return;
  const target = s.cur.w[0];
  const val = normalize($('typer').value, target);
  if (!val) return renderItem();
  if (!target.toLowerCase().startsWith(val.toLowerCase())) return onWrong();
  renderItem();
  if (val.length === target.length) {
    s.busy = true;
    $('p-word').classList.add('done');
    setTimeout(() => { $('p-word').classList.remove('done'); grade(s.cur); nextItem(); }, 350);
  }
}

function onWrong() {
  const it = S.session.cur;
  it.failed = true;
  it.reveal = true; // 打錯就顯示答案，照著重打一次
  today().wrong++;
  $('typer').value = '';
  navigator.vibrate?.(50);
  const st = $('stage');
  st.classList.remove('shake');
  void st.offsetWidth;
  st.classList.add('shake');
  renderItem();
}

function showHint() {
  const it = S.session?.cur;
  if (!it || it.reveal) return;
  it.failed = true; // 看答案視同沒記住
  it.reveal = true;
  renderItem();
  $('typer').focus();
}

function grade(it) {
  const s = S.session, day = today(), word = it.w[0];
  const first = !it.retry && !it.recall;
  if (first) {
    s.done++;
    day.typed++;
    if (!it.failed) { s.clean++; day.correct++; }
    const rec = S.prog.get(word) ?? { id: `${S.dict}|${word}`, dict: S.dict, word, stage: 0, due: '', seen: 0, wrong: 0 };
    rec.seen++;
    if (it.failed) rec.wrong++;
    rec.last = dayStr();
    if (it.mode === 'new') {
      rec.stage = 1;
      rec.due = addDays(1);
      day.newByDict[S.dict] = (day.newByDict[S.dict] ?? 0) + 1;
    } else if (it.mode === 'review') {
      day.reviewed++;
      rec.stage = it.failed ? 1 : Math.min(rec.stage + 1, INTERVALS.length - 1);
      rec.due = addDays(INTERVALS[rec.stage]);
    }
    S.prog.set(word, rec);
    db.putProgress(rec);
  }
  // 打錯的字隔幾題再出現一次；新字照著打完後，隔幾題再默寫一次
  const at = Math.min(3, s.queue.length);
  if (it.failed) s.queue.splice(at, 0, { w: it.w, mode: it.mode, retry: true, reveal: false });
  else if (it.mode === 'new' && first) s.queue.splice(at, 0, { w: it.w, mode: it.mode, recall: true, reveal: false });
  db.putDay(day);
}

function finishSession(completed) {
  const s = S.session;
  if (!s) return;
  S.session = null;
  $('typer').blur();
  const day = today();
  day.ms += Math.min(Date.now() - s.started, 30 * 60 * 1000);
  db.putDay(day);
  if (!completed || s.done === 0) return show('home');
  $('d-words').textContent = s.done;
  $('d-acc').textContent = `${Math.round((s.clean / s.done) * 100)}%`;
  $('d-time').textContent = Math.max(1, Math.round((Date.now() - s.started) / 60000));
  const tomorrow = addDays(1);
  let dueTomorrow = 0;
  for (const r of S.prog.values()) if (r.due <= tomorrow) dueTomorrow++;
  $('d-note').textContent = dueTomorrow ? `明天有 ${dueTomorrow} 個字等你複習。` : '';
  show('done');
}

// ---------- 統計 ----------

function weakWords() {
  const byName = new Map(S.words.map((w) => [w[0], w]));
  return [...S.prog.values()]
    .filter((r) => r.wrong > 0 && byName.has(r.word))
    .sort((a, b) => b.wrong - a.wrong)
    .slice(0, 20)
    .map((r) => ({ w: byName.get(r.word), wrong: r.wrong }));
}

function renderStats() {
  let typed = 0, correct = 0;
  for (const d of S.days.values()) { typed += d.typed; correct += d.correct; }
  $('s-streak').textContent = streak();
  $('s-total').textContent = typed;
  $('s-acc').textContent = typed ? `${Math.round((correct / typed) * 100)}%` : '–';

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ label: d.getDate(), n: S.days.get(dayStr(d))?.typed ?? 0 });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  $('s-chart').replaceChildren(...days.map((d) => {
    const col = document.createElement('div');
    col.className = 'col';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = d.n || '';
    const bar = document.createElement('i');
    bar.style.height = `${(d.n / max) * 100}%`;
    const lab = document.createElement('span');
    lab.className = 'lab';
    lab.textContent = d.label;
    col.append(num, bar, lab);
    return col;
  }));

  const weak = weakWords();
  const list = $('s-weak');
  if (!weak.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = '還沒有打錯的字。';
    list.replaceChildren(li);
  } else {
    list.replaceChildren(...weak.map((x) => {
      const li = document.createElement('li');
      const a = document.createElement('b');
      a.textContent = x.w[0];
      const b = document.createElement('span');
      b.textContent = x.w[1];
      const c = document.createElement('em');
      c.textContent = `錯 ${x.wrong} 次`;
      li.append(a, b, c);
      return li;
    }));
  }
  $('btn-drill').hidden = !weak.length;
}

// ---------- 設定 ----------

function renderSettings() {
  const sel = $('set-dict');
  sel.replaceChildren(...S.index.map((d) => {
    const o = document.createElement('option');
    o.value = d.id;
    o.textContent = `${d.name}（${d.count} 字）`;
    return o;
  }));
  sel.value = S.dict;
  $('set-new').value = String(S.newPerDay);
}

async function exportProgress() {
  const data = await db.exportAll();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `qwerty-mobile-backup-${dayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('已匯出備份檔');
}

async function importProgress(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!confirm('匯入會取代這支手機上現有的進度，確定嗎？')) return;
    await db.importAll(data);
    await loadAll();
    renderSettings();
    toast('已匯入進度');
  } catch (e) {
    toast(e instanceof SyntaxError ? '檔案格式不正確' : e.message);
  }
}

// ---------- 事件 ----------

function bind() {
  $('tabs').addEventListener('click', (e) => { const v = e.target.dataset?.view; if (v) show(v); });
  $('btn-start').addEventListener('click', () => startSession('daily'));
  $('btn-more').addEventListener('click', () => startSession('more'));
  $('btn-drill').addEventListener('click', () => startSession('drill'));
  $('btn-quit').addEventListener('click', () => finishSession(false));
  $('btn-done-home').addEventListener('click', () => show('home'));

  const typer = $('typer');
  typer.addEventListener('input', onType);
  typer.addEventListener('focus', () => $('stage').classList.add('focused'));
  typer.addEventListener('blur', () => $('stage').classList.remove('focused'));
  $('stage').addEventListener('click', () => typer.focus());
  $('btn-hint').addEventListener('pointerdown', (e) => e.preventDefault()); // 不要搶走輸入焦點
  $('btn-hint').addEventListener('click', (e) => { e.stopPropagation(); showHint(); });

  $('set-dict').addEventListener('change', async (e) => {
    try {
      await loadDict(e.target.value);
      await db.setSetting('dict', S.dict);
      toast('已切換詞庫');
    } catch (err) {
      e.target.value = S.dict;
      toast(err.message);
    }
  });
  $('set-new').addEventListener('change', async (e) => {
    S.newPerDay = Number(e.target.value);
    await db.setSetting('newPerDay', S.newPerDay);
  });
  $('btn-export').addEventListener('click', exportProgress);
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) importProgress(f);
  });

  let installEvent;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('install-card').hidden = false;
  });
  $('btn-install').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    $('install-card').hidden = true;
  });
}

async function main() {
  bind();
  try {
    await loadAll();
    show('home');
  } catch (e) {
    console.error(e);
    toast('載入失敗，請連上網路後重新開啟');
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  navigator.storage?.persist?.(); // 請瀏覽器不要自動清掉進度
}

main();
