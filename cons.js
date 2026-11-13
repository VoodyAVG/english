// Закрепление слов: три ступени после тренажёра — чтение, на слух, сборка фразы.
// Работает внутри index.html и пользуется его данными (S, save, speak и т. д.).
// Ступень слова (card.cons.st): 0 узнаю → 1 понимаю → 2 слышу → 3 строю.
// Все задания проверяются автоматически: без микрофона и свободного ввода.
(function () {
  "use strict";

  const LV = ["узнаю", "понимаю", "слышу", "строю"];
  const LV_ICON = ["🙂", "📖", "🎧", "🧩"];
  const TASK = [
    { name: "Чтение", icon: "📖" },
    { name: "На слух", icon: "🎧" },
    { name: "Сборка фразы", icon: "🧩" }
  ];
  const LOG_MAX = 300, PACK_MAX = 800;
  const RKEY = "english_reader_v1";

  // ---------- стили ----------
  const css = `
  .cons-ladder{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center}
  .cons-ladder div{background:var(--bg);border-radius:12px;padding:10px 2px}
  .cons-ladder b{display:block;font-size:22px}
  .cons-ladder span{font-size:12px;color:var(--muted)}
  .cons-ladder i{font-style:normal;font-size:18px;display:block}
  .cons-arrow{text-align:center;color:var(--muted);font-size:12px;margin-top:8px}
  .cons-top{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin-bottom:12px}
  .cons-bar{height:4px;background:var(--line);border-radius:4px;margin:-4px 0 14px;overflow:hidden}
  .cons-bar div{height:100%;background:var(--accent);border-radius:4px;transition:width .3s}
  .cons-q{font-size:15px;color:var(--muted);margin-bottom:8px}
  .cons-s{font-size:21px;line-height:1.5;margin-bottom:6px;word-break:break-word}
  .cons-s b{color:var(--accent)}
  .cons-w{font-size:32px;font-weight:700;text-align:center;margin:10px 0 0}
  .cons-hint{font-size:15px;color:var(--muted);margin-top:4px}
  .gap{display:inline-block;min-width:70px;border-bottom:2px solid var(--accent);color:var(--accent);text-align:center}
  .opts{display:grid;gap:8px;margin-top:16px}
  .opt{background:var(--bg);color:var(--text);border:1px solid var(--line);text-align:left;font-weight:500;padding:13px 14px}
  .opt.right{background:var(--good);border-color:var(--good);color:#fff}
  .opt.wrong{background:var(--again);border-color:var(--again);color:#fff}
  .fb{border-radius:12px;padding:12px 14px;margin-top:14px;font-size:15px}
  .fb.ok{background:rgba(47,158,91,.13)}
  .fb.bad{background:rgba(229,72,77,.12)}
  .fb.mid{background:rgba(232,137,12,.13)}
  .fb .r{font-size:17px;margin-top:6px}
  .fb s{color:var(--again);text-decoration:line-through}
  .fb u{color:var(--good);text-decoration:none;font-weight:600}
  .btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .btns>*{flex:1 1 140px}
  .logi{padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
  .logi:last-child{border-bottom:none}
  .logi .a{font-size:15px;margin:2px 0}
  .badge{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;background:var(--bg);border:1px solid var(--line);color:var(--muted)}
  .up{padding:6px 0;border-bottom:1px solid var(--line)}
  .up:last-child{border-bottom:none}
  .play{width:86px;height:86px;border-radius:50%;font-size:34px;padding:0;display:block;margin:14px auto 4px}
  .slot{min-height:56px;border:2px dashed var(--line);border-radius:12px;padding:8px;display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;align-content:flex-start}
  .slot.ok{border-color:var(--good);border-style:solid}
  .slot.bad{border-color:var(--again);border-style:solid}
  .tiles{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .tile{background:var(--card);border:1px solid var(--line);color:var(--text);padding:9px 12px;border-radius:10px;font-weight:500;font-size:17px;box-shadow:var(--shadow)}
  .slot .tile{background:var(--accent-soft);border-color:transparent}
  .tile.used{visibility:hidden}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  // ---------- данные ----------
  const cons = c => Object.assign({ st: 0, next: 0, ok: 0, bad: 0 }, c.cons || {});
  function setCons(c, patch) { c.cons = Object.assign(cons(c), patch); c.mod = Date.now(); }
  const lastRev = c => (c.due || 0) - (c.ivl || 0) * DAY;
  const reviewCards = () => S.cards.filter(c => c.state === "review");
  const eligible = () => { const now = Date.now(); return reviewCards().filter(c => cons(c).st < 3 && (cons(c).next || 0) <= now); };
  const sessionSize = () => S.settings.consN || 10;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickOne = a => a[Math.floor(Math.random() * a.length)];
  const fmtDate = t => new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

  // 13.11.2026: ступени «пишу» и «говорю» заменены на «слышу» и «строю»; слова с них возвращаются на «понимаю»
  function migrate() {
    if ((S.consV || 0) >= 2) return;
    S.cards.forEach(c => { if (c.cons && c.cons.st >= 2) setCons(c, { st: 1, next: 0 }); });
    S.consV = 2; save();
  }
  // ---------- сравнение текста ----------
  const CONTR = [[/\bcan't\b/g, "cannot"], [/\bwon't\b/g, "will not"], [/\bshan't\b/g, "shall not"], [/n't\b/g, " not"],
    [/'re\b/g, " are"], [/'m\b/g, " am"], [/'ll\b/g, " will"], [/'ve\b/g, " have"], [/'d\b/g, " would"],
    [/\b(it|that|what|there|he|she|who|here|where)'s\b/g, "$1 is"], [/\blet's\b/g, "let us"], [/\bcan not\b/g, "cannot"]];
  function norm(s) {
    s = String(s || "").toLowerCase().replace(/[’‘`]/g, "'");
    CONTR.forEach(([r, v]) => { s = s.replace(r, v); });
    return s.replace(/[^a-z0-9' ]+/g, " ").replace(/(^|[^a-z])'+/g, "$1 ").replace(/'+(?![a-z])/g, " ").replace(/\s+/g, " ").trim();
  }
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  const words = s => norm(s).split(" ").filter(Boolean);

  // ---------- поиск слова в предложении (с учётом форм) ----------
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function core(en) {
    let s = String(en || "").toLowerCase().replace(/[’]/g, "'").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").split(/[\/;,]/)[0];
    s = s.replace(/\b(sth|smth|smb|sb|something|someone|somebody|one's|oneself)\b/g, " ")
      .replace(/^\s*to\s+(?=[a-z])/, "").replace(/[^a-z' -]+/g, " ").replace(/\s+/g, " ").trim();
    return s;
  }
  function tokRe(t) {
    let s;
    if (/[^aeiou]y$/.test(t) && t.length > 2) s = reEsc(t.slice(0, -1)) + "(?:y|i)";
    else if (/e$/.test(t) && t.length > 3) s = reEsc(t.slice(0, -1)) + "e?";
    else if (t.length > 2) s = reEsc(t) + reEsc(t.slice(-1)) + "?";
    else s = reEsc(t);
    return s + "(?:s|es|ed|d|ing|'s)?";
  }
  function wordRe(en) {
    const toks = core(en).split(/[\s-]+/).filter(Boolean);
    if (!toks.length) return null;
    const body = toks.map(tokRe).join("(?:[\\s-]+[a-z']+){0,2}?[\\s-]+");
    try { return new RegExp("(^|[^a-z'])(" + body + ")(?![a-z'])", "i"); } catch (e) { return null; }
  }
  function findWord(sent, en) {
    const r = wordRe(en); if (!r || !sent) return null;
    const m = r.exec(String(sent).replace(/’/g, "'"));
    if (!m) return null;
    const start = m.index + m[1].length;
    return { start, end: start + m[2].length, text: String(sent).slice(start, start + m[2].length) };
  }

  // ---------- задания ----------
  function packItems(c) {
    const p = S.pack; if (!p || !Array.isArray(p.items)) return [];
    const k = c.en.toLowerCase().trim();
    return p.items.filter(it => String(it.w || "").toLowerCase().trim() === k && it.ru && Array.isArray(it.en) && it.en.length);
  }
  function clozeSents(c) {
    const out = [], seen = new Set();
    const add = (en, ru) => { const m = findWord(en, c.en); if (m && !seen.has(en)) { seen.add(en); out.push({ en, ru: ru || "", m }); } };
    if (c.ex) add(c.ex, "");
    packItems(c).forEach(it => add(it.en[0], it.ru));
    return out;
  }
  const FILL_EN = ["window", "decide", "quiet", "borrow", "travel", "careful", "answer", "neighbour", "weather", "promise"];
  const FILL_RU = ["окно", "решать", "тихий", "одалживать", "путешествовать", "осторожный", "ответ", "сосед", "погода", "обещать"];
  function distract(c, field, n) {
    const mine = String(c[field]).toLowerCase().trim(), seen = new Set([mine]), out = [];
    shuffle(S.cards.filter(x => x.id !== c.id && x[field])).forEach(x => {
      const k = String(x[field]).toLowerCase().trim();
      if (out.length < n && !seen.has(k)) { seen.add(k); out.push(x[field]); }
    });
    shuffle((field === "en" ? FILL_EN : FILL_RU).slice()).forEach(w => { if (out.length < n && !seen.has(w)) { seen.add(w); out.push(w); } });
    return out;
  }
  const otherWord = (it, c) => String(it.w || "").toLowerCase().trim() !== c.en.toLowerCase().trim();
  function distractRu(c, n) { // переводы чужих предложений из пакета
    const seen = new Set(), out = [];
    shuffle(((S.pack && S.pack.items) || []).filter(it => it.ru && otherWord(it, c))).forEach(it => {
      if (out.length < n && !seen.has(it.ru)) { seen.add(it.ru); out.push(it.ru); }
    });
    return out;
  }
  // слова предложения для плиток: без знаков препинания по краям
  function toks(s) {
    const t = String(s || "").replace(/’/g, "'").split(/\s+/).map(w => w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "")).filter(Boolean);
    if (t.length && !/^I('|$)/.test(t[0]) && t[0].slice(1) === t[0].slice(1).toLowerCase()) t[0] = t[0][0].toLowerCase() + t[0].slice(1);
    return t;
  }
  function tileSet(parts) {
    const tiles = parts.map((w, i) => ({ w, i }));
    for (let k = 0; k < 6; k++) { shuffle(tiles); if (parts.length < 2 || tiles.some((x, j) => x.i !== j)) break; }
    return tiles;
  }
  const okLen = s => { const n = toks(s).length; return n >= 3 && n <= 14; };
  function makeTask(c) {
    const s = cons(c).st, cl = clozeSents(c), pk = packItems(c);
    if (s === 0) {
      if (cl.length) {
        const x = pickOne(cl);
        if (Math.random() < 0.5) return { k: "r-gap", s: x, opts: shuffle([c.en, ...distract(c, "en", 3)]), right: c.en };
        return { k: "r-mean", s: x, opts: shuffle([c.ru, ...distract(c, "ru", 3)]), right: c.ru };
      }
      if (Math.random() < 0.5) return { k: "r-word", opts: shuffle([c.ru, ...distract(c, "ru", 3)]), right: c.ru };
      return { k: "r-back", opts: shuffle([c.en, ...distract(c, "en", 3)]), right: c.en };
    }
    if (s === 1) { // на слух
      if (pk.length) {
        const it = pickOne(pk), other = distractRu(c, 3);
        if (other.length >= 2) return { k: "l-sent", say: it.en[0], it, opts: shuffle([it.ru, ...other]), right: it.ru };
      }
      if (cl.length) { const x = pickOne(cl); return { k: "l-word", say: x.en, s: x, opts: shuffle([c.en, ...distract(c, "en", 3)]), right: c.en }; }
      return { k: "l-mean", say: c.en, opts: shuffle([c.ru, ...distract(c, "ru", 3)]), right: c.ru };
    }
    // сборка фразы
    const pk2 = pk.filter(it => okLen(it.en[0]));
    if (pk2.length) { const it = pickOne(pk2); return { k: "b-sent", ru: it.ru, target: it.en[0], alts: it.en, tiles: tileSet(toks(it.en[0])) }; }
    const cl2 = cl.filter(x => okLen(x.en));
    if (cl2.length) { const x = pickOne(cl2); return { k: "b-sent", ru: "", target: x.en, alts: [x.en], tiles: tileSet(toks(x.en)) }; }
    const multi = /\s/.test(c.en.trim());
    const parts = multi ? toks(c.en) : c.en.trim().toLowerCase().split("");
    return { k: "b-word", ru: c.ru, target: c.en.trim(), alts: [c.en.trim()], join: multi ? " " : "", tiles: tileSet(parts) };
  }

  // ---------- сессия ----------
  let run = null;      // { tasks, i, res: [] }
  let ui = {};         // состояние текущего задания

  function start() {
    const list = eligible().sort((a, b) => lastRev(b) - lastRev(a)).slice(0, sessionSize());
    if (!list.length) { render(); return; }
    const tasks = shuffle(list.map(c => Object.assign({ cid: c.id, st: cons(c).st }, makeTask(c)))).sort((a, b) => a.st - b.st);
    run = { tasks, i: 0, res: [] };
    ui = {}; render(); autoPlay();
  }
  function stop() { run = null; ui = {}; render(); }
  const curTask = () => run && run.tasks[run.i];
  const curCard = () => { const t = curTask(); return t && getCard(t.cid); };

  // итог задания: pass — ступень вверх; fail — ошибка, слово раньше вернётся в тренажёр
  function finish(mode) {
    const c = curCard(), t = curTask(); if (!c || !t || ui.done) return;
    ui.done = true;
    const cs = cons(c), tomorrow = dayStart() + DAY, now = Date.now();
    if (mode === "pass") setCons(c, { st: Math.min(3, cs.st + 1), next: tomorrow, ok: cs.ok + 1, at: now });
    else {
      setCons(c, { next: tomorrow, bad: cs.bad + 1, at: now });
      if (c.state === "review") { c.ivl = Math.max(1, Math.round(c.ivl * 0.6)); c.due = Math.min(c.due, tomorrow); }
    }
    const d = day(); d.cons = (d.cons || 0) + 1;
    run.res.push({ cid: c.id, w: c.en, from: cs.st, mode });
    save();
  }
  const KIND = { r: "read", l: "listen", b: "build" };
  function logAns(ans, res) { // в журнал для Claude попадают только ошибки сборки фраз
    const c = curCard(), t = curTask(); if (!c || !t) return;
    S.consLog = Array.isArray(S.consLog) ? S.consLog : [];
    S.consLog.push({ id: uid(), at: Date.now(), w: c.en, ru: c.ru, kind: KIND[t.k[0]], type: t.k.slice(2), a: ans, res,
      q: t.ru ? t.ru : "Собрать: " + c.en, ref: t.target || "" });
    if (S.consLog.length > LOG_MAX) S.consLog = S.consLog.slice(-LOG_MAX);
  }
  function next() {
    if (!run) return;
    run.i++; ui = {};
    render(); autoPlay();
  }
  // озвучка для заданий на слух: запускается сразу после нажатия кнопки
  function autoPlay() { const t = curTask(); if (t && t.say && !ui.res) setTimeout(() => sayIt(t.say, false), 150); }
  function sayIt(text, slow) {
    const r = S.settings.rate;
    if (slow) S.settings.rate = Math.max(0.5, (r || 0.9) - 0.3);
    speak(text);
    S.settings.rate = r;
  }

  // ---------- отрисовка ----------
  const V = () => document.querySelector("#v-cons");
  function gapText(s) { return s.en.slice(0, s.m.start) + "_____" + s.en.slice(s.m.end); }
  function gapHtml(s) { return esc(s.en.slice(0, s.m.start)) + `<span class="gap">?</span>` + esc(s.en.slice(s.m.end)); }
  function markHtml(s) { return esc(s.en.slice(0, s.m.start)) + `<b>${esc(s.m.text)}</b>` + esc(s.en.slice(s.m.end)); }
  const sayBtn = (text, label) => `<button class="plain" data-say-text="${esc(text)}" aria-label="Озвучить">🔊${label ? " " + label : ""}</button>`;

  function render() {
    const v = V(); if (!v) return;
    if (run && run.i >= run.tasks.length) { renderDone(); return; }
    if (run) { renderTask(); return; }
    renderHome();
  }

  function ladder() {
    const n = [0, 0, 0, 0];
    reviewCards().forEach(c => n[cons(c).st]++);
    return n;
  }
  function renderHome() {
    const v = V();
    const n = ladder(), el = eligible(), total = reviewCards().length, size = sessionSize();
    let html = `<div class="box"><h2>💪 Закрепление</h2>
      <div class="cons-ladder">${LV.map((t, i) => `<div><i>${LV_ICON[i]}</i><b>${n[i]}</b><span>${t}</span></div>`).join("")}</div>
      <div class="cons-arrow">чтение → на слух → сборка фразы: каждое слово поднимается на ступень не чаще раза в день</div>
      <div style="height:14px"></div>`;
    if (!S.cards.length || !total) {
      html += `<p class="muted center" style="margin:0">Сюда попадают слова, которые в тренажёре перешли на повторение (после первых дней изучения). Поучи слова, и они появятся здесь.</p>`;
    } else if (el.length) {
      const k = Math.min(el.length, size);
      html += `<button class="wide" id="c-start">Начать (${k} ${plural(k, "задание", "задания", "заданий")})</button>`;
      if (el.length > size) html += `<p class="muted center" style="margin:8px 0 0">Ещё ${el.length - size} ${plural(el.length - size, "слово ждёт", "слова ждут", "слов ждут")}: после этого круга можно пройти ещё один.</p>`;
    } else {
      const done = n[3] === total;
      html += `<p class="center" style="margin:0">✅ На сегодня всё!</p><p class="muted center" style="margin-bottom:0">${done ? `Все слова на повторении уже на ступени «${LV[3]}».` : "Слова, которые сегодня поднялись на ступень, ждут следующую до завтра."}</p>`;
    }
    html += `</div>`;

    // неделя с Claude
    const p = S.pack, unsent = (S.consLog || []).filter(e => e.at > (S.consSent || 0)).length;
    const stale = !p || Date.now() - (p.at || 0) > 7 * DAY;
    const pw = p ? new Set((p.items || []).map(i => String(i.w).toLowerCase())).size : 0;
    html += `<div class="box"><h2>📦 Неделя с Claude</h2>
      <p class="muted" style="margin-top:0">${p
        ? `Задания от Claude загружены ${fmtDate(p.at)}: предложения для ${pw} ${plural(pw, "слова", "слов", "слов")}.`
        : "Пока задания строятся из примеров к словам. Раз в неделю Claude присылает новые предложения для заданий и текст недели."}
      <br>Ошибок для разбора: <b>${unsent}</b></p>
      ${stale && total ? `<div class="hint">🗓️ Пора отправить неделю Claude: скопируй, вставь в чат с Claude, потом загрузи его ответ сюда.</div>` : ""}
      <button class="ghost wide" id="c-exp">📋 Скопировать для Claude</button><div style="height:8px"></div><button class="ghost wide" id="c-imp">📥 Вставить ответ Claude</button>
      <div class="center" style="margin-top:6px"><button class="plain" id="c-log">🗂️ Мои ошибки</button></div>
    </div>`;

    html += `<div class="box"><h2>⚙️ Настройки закрепления</h2>
      <label for="c-n">Заданий за раз</label>
      <select id="c-n">${[6, 10, 15, 20].map(x => `<option value="${x}" ${x === size ? "selected" : ""}>${x}</option>`).join("")}</select>
    </div>`;
    v.innerHTML = html;
  }

  function header(t, c) {
    const T = TASK[t.st];
    const pct = Math.round(run.i / run.tasks.length * 100);
    return `<div class="cons-top"><span>${T.icon} ${T.name} · ${LV[t.st]} → ${LV[t.st + 1]}</span><span>${run.i + 1} / ${run.tasks.length}</span></div>
      <div class="cons-bar"><div style="width:${pct}%"></div></div>`;
  }

  function renderTask() {
    const v = V(), t = curTask(), c = curCard();
    if (!c) { next(); return; }
    const body = t.k[0] === "b" ? buildTask(t, c) : choiceTask(t, c);
    v.innerHTML = `<div class="box">${header(t, c)}${body}</div>
      <div class="center" style="margin-top:4px"><button class="plain" id="c-stop">Закончить сейчас</button></div>`;
    const nx = v.querySelector("#c-next");
    if (nx) setTimeout(() => nx.focus(), 30);
  }

  // ----- выбор ответа: чтение и на слух -----
  function choiceTask(t, c) {
    let q = "";
    if (t.k === "r-gap") q = `<div class="cons-q">Какое слово пропущено?</div><div class="cons-s">${gapHtml(t.s)}</div>`;
    else if (t.k === "r-mean") q = `<div class="cons-q">Что значит выделенное слово?</div><div class="cons-s">${markHtml(t.s)} ${sayBtn(t.s.en)}</div>`;
    else if (t.k === "r-word") q = `<div class="cons-q">Выбери перевод</div><div class="cons-w">${esc(c.en)}</div><div class="center">${sayBtn(c.en)}</div>`;
    else if (t.k === "r-back") q = `<div class="cons-q">Как это по-английски?</div><div class="cons-w">${esc(c.ru)}</div>`;
    else {
      const ask = { "l-sent": "Послушай и выбери перевод", "l-word": "Послушай предложение. Какое слово из твоего списка в нём прозвучало?", "l-mean": "Послушай слово и выбери перевод" }[t.k];
      q = `<div class="cons-q">${ask}</div>
        <button class="play" id="c-play" aria-label="Послушать ещё раз">🔊</button>
        <div class="center"><button class="plain" id="c-slow">🐢 Медленнее</button></div>`;
    }
    const opts = `<div class="opts">${t.opts.map((o, i) => {
      let cls = "opt";
      if (ui.res) { if (o === t.right) cls += " right"; else if (i === ui.pick) cls += " wrong"; }
      return `<button class="${cls}" data-opt="${i}" ${ui.res ? "disabled" : ""}>${i + 1}. ${esc(o)}</button>`;
    }).join("")}</div>`;
    let fb = "";
    if (ui.res) {
      const ok = ui.res === "ok";
      let sent = "";
      if (t.s) sent = `<div class="r">${markHtml(t.s)} ${sayBtn(t.s.en)}</div>${t.s.ru ? `<div class="muted">${esc(t.s.ru)}</div>` : ""}`;
      else if (t.it) sent = `<div class="r">${esc(t.it.en[0])} ${sayBtn(t.it.en[0])}</div><div class="muted">${esc(t.it.ru)}</div>`;
      const nextLv = LV[t.st + 2];
      fb = `<div class="fb ${ok ? "ok" : "bad"}">${ok ? "✅ Верно!" : "❌ Не то."} <b>${esc(c.en)}</b> — ${esc(c.ru)}${sent}
        <div class="muted" style="margin-top:6px">${ok ? `Ступень «${LV[t.st + 1]}» пройдена.${nextLv ? ` Следующая — «${nextLv}», завтра или позже.` : ""}` : "Слово вернётся в тренажёр завтра."}</div></div>
        <div style="height:12px"></div><button class="wide" id="c-next">Дальше</button>`;
    }
    return q + opts + fb;
  }
  function chooseOpt(i) {
    const t = curTask(); if (!t || ui.res || t.k[0] === "b") return;
    ui.pick = i; ui.res = t.opts[i] === t.right ? "ok" : "bad";
    finish(ui.res === "ok" ? "pass" : "fail");
    render();
  }

  // ----- сборка фразы из плиток -----
  function buildTask(t, c) {
    ui.pick = ui.pick || [];
    const word = t.k === "b-word";
    const q = word
      ? `<div class="cons-q">Собери ${t.join ? "выражение" : "слово"}</div><div class="cons-s">${esc(t.ru)}</div>`
      : t.ru ? `<div class="cons-q">Собери перевод из слов</div><div class="cons-s">${esc(t.ru)}</div><div class="cons-hint">💡 со словом <b>${esc(c.en)}</b> — ${esc(c.ru)}</div>`
        : `<div class="cons-q">Собери предложение со словом <b>${esc(c.en)}</b></div><div class="cons-hint">💡 ${esc(c.ru)}</div>`;
    const used = new Set(ui.pick);
    const state = ui.res === "ok" ? " ok" : ui.res === "bad" ? " bad" : "";
    const slot = `<div class="slot${state}">${ui.pick.map((ti, j) => `<button class="tile" data-slot="${j}" ${ui.res ? "disabled" : ""}>${esc(t.tiles[ti].w)}</button>`).join("")}</div>`;
    if (ui.res) {
      const ok = ui.res === "ok";
      const nextLv = LV[t.st + 2];
      return q + slot + `<div class="fb ${ok ? "ok" : "bad"}">${ok ? "✅ Верно!" : "❌ Правильно так:"}
          <div class="r">${esc(t.target)} ${sayBtn(t.target)}</div>${!ok && t.alts.length > 1 ? `<div class="muted">Тоже верно: ${t.alts.slice(1).map(esc).join(" · ")}</div>` : ""}
          <div class="muted" style="margin-top:6px">${ok ? `Ступень «${LV[t.st + 1]}» пройдена.${nextLv ? ` Следующая — «${nextLv}».` : " Это последняя ступень 🎉"}` : "Слово вернётся в тренажёр завтра."}</div></div>
        <div style="height:12px"></div><button class="wide" id="c-next">Дальше</button>`;
    }
    const pool = `<div class="tiles">${t.tiles.map((x, i) => `<button class="tile${used.has(i) ? " used" : ""}" data-tile="${i}">${esc(x.w)}</button>`).join("")}</div>`;
    const full = ui.pick.length === t.tiles.length;
    return q + slot + pool + (ui.again ? `<div class="fb mid">🤔 Пока не так. Нажми на слово сверху, чтобы вернуть его, и попробуй ещё раз.</div>` : "")
      + `<div class="btns"><button class="ghost" id="c-reset" ${ui.pick.length ? "" : "disabled"}>↺ Сбросить</button><button id="c-bcheck" ${full ? "" : "disabled"}>Проверить</button></div>`;
  }
  function builtText(t) { return ui.pick.map(i => t.tiles[i].w).join(t.join !== undefined ? t.join : " "); }
  function checkBuild() {
    const t = curTask(); if (!t || ui.res || t.k[0] !== "b" || ui.pick.length !== t.tiles.length) return;
    const ans = builtText(t);
    const good = t.k === "b-word" ? ans.toLowerCase() === t.target.toLowerCase() : t.alts.some(a => norm(a) === norm(ans));
    if (good) { ui.res = "ok"; finish("pass"); }
    else if (!ui.again) { ui.again = true; }   // одна попытка исправиться
    else { ui.res = "bad"; logAns(ans, "bad"); finish("fail"); }
    render();
  }

  // ----- итог сессии -----
  function renderDone() {
    const r = run.res;
    const ok = r.filter(x => x.mode === "pass").length, bad = r.filter(x => x.mode === "fail").length, hold = r.filter(x => x.mode === "hold").length;
    const ups = r.filter(x => x.mode === "pass");
    const more = eligible().length;
    V().innerHTML = `<div class="box center"><div class="big">🎉</div><h2>Закрепление пройдено!</h2>
        <div class="stats" style="margin-top:12px"><div class="stat"><b>${ok}</b><span>верно</span></div><div class="stat"><b>${bad}</b><span>${plural(bad, "ошибка", "ошибки", "ошибок")}</span></div><div class="stat"><b>${hold}</b><span>не уверен</span></div></div>
        ${bad ? `<p class="muted" style="margin-bottom:0">Слова с ошибками вернутся в тренажёр завтра.</p>` : ""}</div>
      ${ups.length ? `<div class="box"><h2>Поднялись на ступень</h2>${ups.map(x => `<div class="up">${LV_ICON[x.from + 1]} <b>${esc(x.w)}</b> <span class="muted">→ ${LV[x.from + 1]}</span></div>`).join("")}</div>` : ""}
      ${more ? `<button class="wide" id="c-again">Ещё круг (${Math.min(more, sessionSize())})</button><div style="height:8px"></div>` : ""}
      <button class="wide ghost" id="c-home">Готово</button>`;
  }

  // ---------- неделя с Claude: экспорт ----------
  function exportText() {
    const sent = S.consSent || 0;
    const log = (S.consLog || []).filter(e => e.at > sent);
    const list = reviewCards().filter(c => cons(c).st < 3)
      .sort((a, b) => (packItems(a).length - packItems(b).length) || (lastRev(b) - lastRev(a))).slice(0, 60);
    const kindName = e => ({ write: "письмо", speak: "речь", listen: "на слух", build: "сборка фразы", read: "чтение" }[e.kind] || e.kind) + ", " + ({ tr: "перевод", gap: "пропуск", free: "своё предложение", sent: "предложение", word: "слово" }[e.type] || e.type);
    const resName = { self: "я счёл верным", bad: "я ошибся", free: "я думаю, верно", unsure: "не уверен" };
    let txt = `Привет, Claude! Это еженедельный пакет «Закрепление» из моего тренажёра английского (сайт voodyavg.github.io/english, мой уровень A2, иду к B1).

Сделай, пожалуйста, две вещи.

1) Разбери мои ошибки из раздела «МОИ ОТВЕТЫ» (это задания, где я собирал фразу из слов и ошибся): мой вариант → правильный и коротко по-русски, почему именно так. В конце 2–3 главных совета, над чем мне поработать.

2) Составь новый пакет заданий: один блок кода JSON строго в таком формате (без комментариев внутри):
{"v":1,"made":"ГГГГ-ММ-ДД",
 "items":[{"w":"слово точно как в моём списке","ru":"предложение на русском","en":["основной перевод","другой верный вариант"]}],
 "again":["слова из моего списка, в которых я ошибался"],
 "text":{"title":"Заголовок","level":"A2-B1","topic":"тема","text":"Текст...","glossary":[["слово","перевод","форма, как в тексте"]],"questions":[["Вопрос?",["вариант 1","вариант 2","вариант 3","вариант 4"],0,"e"]]}}

Правила для items: по 2 предложения на каждое слово из списка «СЛОВА»; простые жизненные фразы на 6–14 слов, уровень A2–B1; поле "w" пиши точно как в списке; английское предложение должно содержать это слово (можно в другой форме); в "en" 2–4 верных варианта перевода, первый самый естественный.
Правила для text: связный интересный текст недели (350–500 слов), где встречается как можно больше слов из списка; темы мне интересны футбол, шахматы, страны мира, жизненные ситуации; устойчивые выражения можно взять в {фигурные скобки}; 10 вопросов с 4 вариантами, номер правильного с нуля, уровни "e" (лёгкий), "m" (средний), "h" (сложный).

СЛОВА (слово | перевод | пример | ступень):
`;
    txt += list.length ? list.map(c => [c.en, c.ru, c.ex || "—", LV[cons(c).st]].join(" | ")).join("\n") : "(новых слов для заданий пока нет — сделай items пустым и просто текст недели)";
    txt += `\n\nМОИ ОТВЕТЫ (с прошлой отправки):\n`;
    txt += log.length ? log.map((e, i) => `${i + 1}. [${kindName(e)}] слово: ${e.w} (${e.ru || ""})\n   задание: ${e.q}\n   мой ответ: «${e.a || "—"}»${e.ref ? `\n   ${e.kind === "build" ? "правильно" : "образец"}: ${e.ref}` : ""}${e.kind === "build" ? "" : `\n   моя оценка: ${resName[e.res] || e.res}`}`).join("\n") : "(ошибок за неделю нет)";
    return { txt, words: list.length, answers: log.length };
  }
  function openExport() {
    const { txt, words: nw, answers } = exportText();
    S.consPending = Date.now(); save();
    $("#sheet").innerHTML = `<h2>Отправь это Claude</h2>
      <p class="muted" style="margin-top:0">Внутри: ${nw} ${plural(nw, "слово", "слова", "слов")} для новых заданий и ${answers} ${plural(answers, "ошибку", "ошибки", "ошибок")} для разбора. Скопируй, вставь в чат с Claude, а его ответ целиком загрузи кнопкой «📥 Вставить ответ».</p>
      <textarea id="x-t" style="min-height:220px">${esc(txt)}</textarea>
      <div class="row" style="margin-top:12px"><button class="ghost" id="x-c">Закрыть</button><button id="x-copy">📋 Копировать</button></div>`;
    $("#ov").classList.add("on");
    $("#x-c").onclick = closeSheet;
    $("#x-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(txt); toast("Скопировано. Вставь в чат с Claude"); }
      catch (_) { const t = $("#x-t"); t.select(); document.execCommand("copy"); toast("Скопировано"); }
    };
  }

  // ---------- неделя с Claude: импорт ----------
  function parsePack(text) {
    const cands = [];
    const re = /```[a-zA-Z]*\s*([\s\S]*?)```/g; let m;
    while ((m = re.exec(text))) cands.push(m[1]);
    cands.push(text);
    for (const s of cands) {
      const a = s.indexOf("{"), b = s.lastIndexOf("}");
      if (a < 0 || b <= a) continue;
      try { const p = JSON.parse(s.slice(a, b + 1)); if (p && (Array.isArray(p.items) || p.text)) return p; } catch (e) {}
    }
    throw new Error("Не нашёл в тексте пакет заданий. Скопируй ответ Claude целиком, вместе с блоком кода.");
  }
  function importPack(text) {
    const p = parsePack(text);
    const byWord = new Map(S.cards.map(c => [c.en.toLowerCase().trim(), c]));
    const items = [], unknown = new Set();
    (Array.isArray(p.items) ? p.items : []).forEach(it => {
      if (!it || !it.w || !it.ru) return;
      const en = (Array.isArray(it.en) ? it.en : [it.en]).map(x => String(x || "").trim()).filter(Boolean);
      if (!en.length) return;
      const w = String(it.w).trim();
      if (!byWord.has(w.toLowerCase())) { unknown.add(w); return; }
      items.push({ w, ru: String(it.ru).trim(), en });
    });
    const now = Date.now();
    const newWords = new Set(items.map(i => i.w.toLowerCase()));
    const old = (S.pack && Array.isArray(S.pack.items) ? S.pack.items : []).filter(i => !newWords.has(String(i.w).toLowerCase()));
    if (items.length || !S.pack) S.pack = { at: now, made: p.made || today(), items: old.concat(items).slice(-PACK_MAX) };
    else S.pack.at = now;
    // слова с ошибками: на ступень ниже
    let again = 0;
    (Array.isArray(p.again) ? p.again : []).forEach(w => {
      const c = byWord.get(String(w).toLowerCase().trim()); if (!c) return;
      const cs = cons(c); setCons(c, { st: Math.max(0, cs.st - 1), next: 0 }); again++;
    });
    // текст недели → в читалку
    let textTitle = "";
    const tx = p.text;
    if (tx && tx.title && tx.text && String(tx.text).length > 200) {
      let r = {}; try { r = JSON.parse(localStorage.getItem(RKEY)) || {}; } catch (e) {}
      r.custom = Array.isArray(r.custom) ? r.custom : []; r.done = r.done || {};
      const qs = (Array.isArray(tx.questions) ? tx.questions : []).filter(q => Array.isArray(q) && q[0] && Array.isArray(q[1]) && q[1].length >= 2 && Number.isInteger(q[2]) && q[2] >= 0 && q[2] < q[1].length)
        .map(q => [String(q[0]), q[1].map(String), q[2], ["e", "m", "h"].includes(q[3]) ? q[3] : "m"]);
      const gl = (Array.isArray(tx.glossary) ? tx.glossary : []).filter(g => Array.isArray(g) && g[0] && g[1]).map(g => g.map(String));
      textTitle = String(tx.title);
      r.custom.push({ id: "week-" + now.toString(36), title: "📦 " + textTitle, level: String(tx.level || "A2-B1"), topic: String(tx.topic || "Текст недели"), text: String(tx.text), glossary: gl, questions: qs });
      try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch (e) { textTitle = ""; }
    }
    S.consSent = Math.max(S.consSent || 0, S.consPending || now);
    save();
    return { items: items.length, words: newWords.size, unknown: [...unknown], again, textTitle };
  }
  function openImport() {
    $("#sheet").innerHTML = `<h2>Ответ от Claude</h2>
      <p class="muted" style="margin-top:0">Вставь сюда ответ Claude целиком: я сам найду в нём пакет заданий.</p>
      <textarea id="i-t" style="min-height:200px" placeholder="Вставь сюда..."></textarea>
      <div id="i-msg"></div>
      <div class="row" style="margin-top:12px"><button class="ghost" id="i-c">Закрыть</button><button id="i-go">📥 Загрузить</button></div>`;
    $("#ov").classList.add("on");
    $("#i-c").onclick = closeSheet;
    $("#i-go").onclick = () => {
      const msg = $("#i-msg");
      try {
        const r = importPack($("#i-t").value);
        let h = `<div class="fb ok">✅ Загружено: ${r.items} ${plural(r.items, "предложение", "предложения", "предложений")} для ${r.words} ${plural(r.words, "слова", "слов", "слов")}.`;
        if (r.textTitle) h += `<br>📖 Текст недели «${esc(r.textTitle)}» добавлен в читалку.`;
        if (r.again) h += `<br>🔁 ${r.again} ${plural(r.again, "слово с ошибками опустилось", "слова с ошибками опустились", "слов с ошибками опустились")} на ступень ниже, чтобы повторить.`;
        if (r.unknown.length) h += `<br><span class="muted">Нет в твоём списке, пропущено: ${r.unknown.map(esc).join(", ")}</span>`;
        h += `</div>`;
        msg.innerHTML = h;
        $("#i-go").style.display = "none"; $("#i-c").textContent = "Готово";
        $("#i-t").style.display = "none";
        render();
      } catch (e) { msg.innerHTML = `<div class="fb bad">${esc(e.message || "Ошибка в тексте пакета")}</div>`; }
    };
  }

  // ---------- журнал ответов ----------
  function openLog() {
    const log = (S.consLog || []).slice().reverse().slice(0, 60), sent = S.consSent || 0;
    const badge = { self: "👍 засчитал сам", bad: "❌ ошибка", free: "✍️ своё", unsure: "🤔 не уверен" };
    $("#sheet").innerHTML = `<h2>Мои ошибки</h2>
      ${log.length ? log.map(e => `<div class="logi"><div class="muted">${fmtDate(e.at)} · ${{ write: "✍️", speak: "🗣️", build: "🧩", listen: "🎧" }[e.kind] || "📖"} <b style="color:var(--text)">${esc(e.w)}</b> · <span class="badge">${badge[e.res] || e.res}</span> ${e.at <= sent ? '<span class="badge">проверено Claude</span>' : ""}</div>
        <div class="muted">${esc(e.q)}</div><div class="a">«${esc(e.a || "—")}»</div>${e.ref && e.type !== "free" ? `<div class="muted">образец: ${esc(e.ref)}</div>` : ""}</div>`).join("")
        : `<p class="muted">Пока пусто. Здесь будут фразы, которые не получилось собрать: Claude разберёт их в конце недели.</p>`}
      <div style="height:12px"></div><button class="wide ghost" id="lg-c">Закрыть</button>`;
    $("#ov").classList.add("on");
    $("#lg-c").onclick = closeSheet;
  }

  // ---------- события ----------
  document.querySelector("#v-cons").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.sayText) { speak(b.dataset.sayText); return; }
    if (b.dataset.opt !== undefined) { chooseOpt(+b.dataset.opt); return; }
    if (b.dataset.tile !== undefined) { const i = +b.dataset.tile; if (!ui.res && !(ui.pick || []).includes(i)) { ui.pick = (ui.pick || []).concat(i); render(); } return; }
    if (b.dataset.slot !== undefined) { if (!ui.res) { ui.pick.splice(+b.dataset.slot, 1); render(); } return; }
    const id = b.id;
    if (id === "c-start" || id === "c-again") start();
    else if (id === "c-home") { run = null; render(); }
    else if (id === "c-stop") stop();
    else if (id === "c-next") next();
    else if (id === "c-exp") openExport();
    else if (id === "c-imp") openImport();
    else if (id === "c-log") openLog();
    else if (id === "c-play" || id === "c-slow") { const t = curTask(); if (t && t.say) sayIt(t.say, id === "c-slow"); }
    else if (id === "c-reset") { ui.pick = []; render(); }
    else if (id === "c-bcheck") checkBuild();
  });
  document.querySelector("#v-cons").addEventListener("change", e => {
    if (e.target.id === "c-n") { S.settings.consN = +e.target.value; saveSet(); render(); }
  });
  document.addEventListener("keydown", e => {
    const v = V(); if (!v || !v.classList.contains("on") || !run || $("#ov").classList.contains("on")) return;
    if (e.key === "Enter") { const nx = v.querySelector("#c-next"); if (nx) { e.preventDefault(); next(); } return; }
    const t = curTask();
    if ("1234".includes(e.key) && t && t.k[0] !== "b" && !ui.res) { const i = +e.key - 1; if (i < t.opts.length) chooseOpt(i); }
  });

  migrate();
  window.Cons = {
    render,
    busy: () => !!run,
    available: () => eligible().length,
    stage: c => cons(c).st,
    LV, LV_ICON,
    // для автотестов
    _t: { norm, findWord, core, toks, parsePack, importPack, exportText, makeTask, migrate }
  };
})();
