// Закрепление слов: переводим слова из пассива в активный словарь.
// Работает внутри index.html и пользуется его данными (S, save, speak и т. д.).
// Ступень слова (card.cons.st): 0 узнаю → 1 вспоминаю → 2 перевожу → 3 в речи.
//  0→1: впиши слово в предложение сам (подсказка — первая буква), проверка точная;
//  1→2: переведи фразу с русского вслух, открой образец и оцени себя;
//  2→3: употреби слово в разговоре с Claude, он отметит это в разборе.
// Каждую ступень нужно пройти 2 раза в разные дни (cons.hits).
(function () {
  "use strict";

  const LV = ["узнаю", "вспоминаю", "перевожу", "в речи"];
  const LV_ICON = ["🙂", "✍️", "🗣️", "💬"];
  const TASK = [{ name: "Вспомни слово", icon: "✍️" }, { name: "Переведи фразу", icon: "🗣️" }];
  const NEED = 2;            // успешных дней на ступень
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
  .cons-ru{font-size:16px;color:var(--muted);margin-bottom:10px}
  .cons-hint{font-size:15px;color:var(--muted);margin-top:4px}
  .gap{display:inline-block;min-width:70px;border-bottom:2px solid var(--accent);color:var(--accent);text-align:center}
  .fb{border-radius:12px;padding:12px 14px;margin-top:14px;font-size:15px}
  .fb.ok{background:rgba(47,158,91,.13)}
  .fb.bad{background:rgba(229,72,77,.12)}
  .fb.mid{background:rgba(232,137,12,.13)}
  .fb .r{font-size:17px;margin-top:6px}
  .btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .btns>*{flex:1 1 90px}
  .g-bad{background:var(--again)}.g-mid{background:var(--hard)}.g-ok{background:var(--good)}
  .dots{letter-spacing:3px;font-size:13px;color:var(--muted)}
  .logi{padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
  .logi:last-child{border-bottom:none}
  .logi .a{font-size:15px;margin:2px 0}
  .badge{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;background:var(--bg);border:1px solid var(--line);color:var(--muted)}
  .up{padding:6px 0;border-bottom:1px solid var(--line)}
  .up:last-child{border-bottom:none}
  .chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
  .chips span{background:var(--accent-soft);color:var(--accent);border-radius:999px;padding:4px 10px;font-size:14px;font-weight:600}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  // ---------- данные ----------
  const cons = c => Object.assign({ st: 0, hits: 0, next: 0, ok: 0, bad: 0 }, c.cons || {});
  function setCons(c, patch) { c.cons = Object.assign(cons(c), patch); c.mod = Date.now(); }
  const lastRev = c => (c.due || 0) - (c.ivl || 0) * DAY;
  const reviewCards = () => S.cards.filter(c => c.state === "review");
  const eligible = () => { const now = Date.now(); return reviewCards().filter(c => cons(c).st < 2 && (cons(c).next || 0) <= now); };
  const speechWords = () => reviewCards().filter(c => cons(c).st === 2);
  const sessionSize = () => S.settings.consN || 10;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickOne = a => a[Math.floor(Math.random() * a.length)];
  const fmtDate = t => new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

  // 09.12.2026: новая лестница. Прошлые ступени тренировали узнавание, поэтому все слова начинают с «узнаю».
  function migrate() {
    if ((S.consV || 0) >= 3) return;
    S.cards.forEach(c => { if (c.cons) setCons(c, { st: 0, hits: 0, next: 0 }); });
    S.consV = 3; save();
  }

  // ---------- сравнение текста ----------
  function norm(s) {
    return String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9' -]+/g, " ").replace(/\s+/g, " ").trim();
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
    packItems(c).forEach(it => add(it.en[0], it.ru));
    if (c.ex) add(c.ex, "");
    return out;
  }
  function makeTask(c) {
    const s = cons(c).st;
    if (s === 0) {
      const cl = clozeSents(c);
      if (cl.length) { const x = pickOne(cl); return { k: "recall", s: x, want: x.m.text }; }
      return { k: "recall", s: null, want: c.en.trim() };
    }
    const pk = packItems(c);
    if (pk.length) { const it = pickOne(pk); return { k: "tr", ru: it.ru, refs: it.en }; }
    return { k: "tr", ru: "", refs: c.ex ? [c.ex] : [] };
  }

  // ---------- сессия ----------
  let run = null, ui = {};
  function start() {
    const list = eligible().sort((a, b) => lastRev(b) - lastRev(a)).slice(0, sessionSize());
    if (!list.length) { render(); return; }
    const tasks = shuffle(list.map(c => Object.assign({ cid: c.id, st: cons(c).st }, makeTask(c)))).sort((a, b) => a.st - b.st);
    run = { tasks, i: 0, res: [] }; ui = {}; render();
  }
  function stop() { run = null; ui = {}; render(); }
  const curTask = () => run && run.tasks[run.i];
  const curCard = () => { const t = curTask(); return t && getCard(t.cid); };
  function next() { if (!run) return; run.i++; ui = {}; render(); }

  // pass — засчитанный день (на 2-й ступень вверх); hold — без изменений; fail — ошибка, слово раньше вернётся в тренажёр
  function finish(mode) {
    const c = curCard(), t = curTask(); if (!c || !t || ui.done) return;
    ui.done = true;
    const cs = cons(c), tomorrow = dayStart() + DAY, now = Date.now();
    let up = false;
    if (mode === "pass") {
      const hits = cs.hits + 1; up = hits >= NEED;
      setCons(c, up ? { st: cs.st + 1, hits: 0, next: tomorrow, ok: cs.ok + 1, at: now } : { hits, next: tomorrow, ok: cs.ok + 1, at: now });
    } else if (mode === "fail") {
      setCons(c, { hits: 0, next: tomorrow, bad: cs.bad + 1, at: now });
      if (c.state === "review") { c.ivl = Math.max(1, Math.round(c.ivl * 0.6)); c.due = Math.min(c.due, tomorrow); }
    } else setCons(c, { next: tomorrow, at: now });
    const d = day(); d.cons = (d.cons || 0) + 1;
    run.res.push({ cid: c.id, w: c.en, from: cs.st, mode, up });
    ui.up = up; ui.hits = up ? 0 : cons(c).hits;
    save();
  }
  function logAns(ans, ref, q) {
    const c = curCard(), t = curTask(); if (!c || !t) return;
    S.consLog = Array.isArray(S.consLog) ? S.consLog : [];
    S.consLog.push({ id: uid(), at: Date.now(), w: c.en, ru: c.ru, kind: t.k, a: ans, ref, q, res: "bad" });
    if (S.consLog.length > LOG_MAX) S.consLog = S.consLog.slice(-LOG_MAX);
  }

  // ---------- отрисовка ----------
  const V = () => document.querySelector("#v-cons");
  const gapHtml = s => esc(s.en.slice(0, s.m.start)) + `<span class="gap">?</span>` + esc(s.en.slice(s.m.end));
  const markHtml = s => esc(s.en.slice(0, s.m.start)) + `<b>${esc(s.m.text)}</b>` + esc(s.en.slice(s.m.end));
  const sayBtn = text => `<button class="plain" data-say-text="${esc(text)}" aria-label="Озвучить">🔊</button>`;

  function render() {
    const v = V(); if (!v) return;
    if (run && run.i >= run.tasks.length) { renderDone(); return; }
    if (run) { renderTask(); return; }
    renderHome();
  }
  function ladder() { const n = [0, 0, 0, 0]; reviewCards().forEach(c => n[Math.min(3, cons(c).st)]++); return n; }

  function renderHome() {
    const n = ladder(), el = eligible(), total = reviewCards().length, size = sessionSize();
    let html = `<div class="box"><h2>💪 Закрепление</h2>
      <div class="cons-ladder">${LV.map((t, i) => `<div><i>${LV_ICON[i]}</i><b>${n[i]}</b><span>${t}</span></div>`).join("")}</div>
      <div class="cons-arrow">вспомнить слово → перевести фразу → сказать в разговоре. Каждую ступень проходишь 2 раза в разные дни</div>
      <div style="height:14px"></div>`;
    if (!total) html += `<p class="muted center" style="margin:0">Сюда попадают слова, которые в тренажёре перешли на повторение. Поучи слова, и они появятся здесь.</p>`;
    else if (el.length) {
      const k = Math.min(el.length, size);
      html += `<button class="wide" id="c-start">Начать (${k} ${plural(k, "задание", "задания", "заданий")})</button>`;
      if (el.length > size) html += `<p class="muted center" style="margin:8px 0 0">Ещё ${el.length - size} ${plural(el.length - size, "слово ждёт", "слова ждут", "слов ждут")}: после этого круга можно пройти ещё один.</p>`;
    } else html += `<p class="center" style="margin:0">✅ На сегодня всё!</p><p class="muted center" style="margin-bottom:0">Слова, с которыми ты сегодня работал, вернутся завтра.</p>`;
    html += `</div>`;

    const sw = speechWords();
    html += `<div class="box"><h2>💬 Слова для речи</h2>
      <p class="muted" style="margin-top:0">${sw.length
        ? `${sw.length} ${plural(sw.length, "слово ты уже умеешь", "слова ты уже умеешь", "слов ты уже умеешь")} вспоминать и переводить. Последний шаг — употребить их в живом разговоре.`
        : "Здесь соберутся слова, которые ты уже умеешь вспоминать и переводить. Их останется употребить в живом разговоре."}</p>
      ${sw.length ? `<div class="chips">${sw.slice(0, 12).map(c => `<span>${esc(c.en)}</span>`).join("")}${sw.length > 12 ? `<span>+${sw.length - 12}</span>` : ""}</div>
      <button class="wide" id="c-talk">📋 Скопировать для разговора с Claude</button>
      <p class="muted" style="margin:8px 0 0">Вставь в чат проекта English Speaking и поговорите. В конце Claude даст блок кода: загрузи его кнопкой «📥 Вставить ответ Claude» ниже.</p>` : ""}
    </div>`;

    const p = S.pack, unsent = (S.consLog || []).filter(e => e.at > (S.consSent || 0)).length;
    const stale = !p || Date.now() - (p.at || 0) > 7 * DAY;
    const pw = p ? new Set((p.items || []).map(i => String(i.w).toLowerCase())).size : 0;
    html += `<div class="box"><h2>📦 Неделя с Claude</h2>
      <p class="muted" style="margin-top:0">${p ? `Задания от Claude загружены ${fmtDate(p.at)}: предложения для ${pw} ${plural(pw, "слова", "слов", "слов")}.`
        : "Раз в неделю Claude присылает предложения для заданий, новые слова в банк и текст недели."}
      <br>Ошибок для разбора: <b>${unsent}</b></p>
      ${stale && total ? `<div class="hint">🗓️ Пора отправить неделю Claude: скопируй, вставь в чат с Claude, потом загрузи его ответ сюда.</div>` : ""}
      <button class="ghost wide" id="c-exp">📋 Скопировать для Claude</button><div style="height:8px"></div><button class="ghost wide" id="c-imp">📥 Вставить ответ Claude</button>
      <div class="center" style="margin-top:6px"><button class="plain" id="c-log">🗂️ Мои ошибки</button></div>
    </div>
    <div class="box"><h2>⚙️ Настройки закрепления</h2>
      <label for="c-n">Заданий за раз</label>
      <select id="c-n">${[6, 10, 15, 20].map(x => `<option value="${x}" ${x === size ? "selected" : ""}>${x}</option>`).join("")}</select>
    </div>`;
    V().innerHTML = html;
  }

  function renderTask() {
    const t = curTask(), c = curCard();
    if (!c) { next(); return; }
    const T = TASK[t.st], pct = Math.round(run.i / run.tasks.length * 100);
    const dots = "●".repeat(cons(c).hits) + "○".repeat(Math.max(0, NEED - cons(c).hits));
    const head = `<div class="cons-top"><span>${T.icon} ${T.name} <span class="dots">${ui.done ? "" : dots}</span></span><span>${run.i + 1} / ${run.tasks.length}</span></div>
      <div class="cons-bar"><div style="width:${pct}%"></div></div>`;
    V().innerHTML = `<div class="box">${head}${t.k === "recall" ? recallTask(t, c) : trTask(t, c)}</div>
      <div class="center" style="margin-top:4px"><button class="plain" id="c-stop">Закончить сейчас</button></div>`;
    const inp = V().querySelector("#c-in");
    if (inp && !ui.res) setTimeout(() => inp.focus(), 30);
    const nx = V().querySelector("#c-next");
    if (nx) setTimeout(() => nx.focus(), 30);
  }
  function stepNote(t) {
    if (ui.res === "bad" || ui.res === "fail") return "Слово вернётся в тренажёр завтра, а это задание повторим.";
    if (ui.res === "hold") return "Засчитаем, когда получится легко. Повторим завтра.";
    if (ui.up) return t.st === 0 ? `Ступень пройдена: слово переходит к переводу фраз 🎉` : `Ступень пройдена: слово готово для живой речи 💬`;
    return `Засчитано ${ui.hits} из ${NEED}. Ещё раз завтра или позже, и ступень пройдена.`;
  }
  const nextBtn = `<div style="height:12px"></div><button class="wide" id="c-next">Дальше</button>`;

  // ----- ступень 1: вспомни слово -----
  function recallTask(t, c) {
    const w = t.want, hint = w.split(/\s+/).map(p => p[0] + "_".repeat(Math.max(0, p.length - 1))).join("   ");
    let q;
    if (t.s) q = `<div class="cons-q">Впиши пропущенное слово</div>${t.s.ru ? `<div class="cons-ru">${esc(t.s.ru)}</div>` : `<div class="cons-ru">${esc(c.ru)}</div>`}<div class="cons-s">${ui.res ? markHtml(t.s) : gapHtml(t.s)}</div>`;
    else q = `<div class="cons-q">Как это по-английски?</div><div class="cons-s">${esc(c.ru)}</div>`;
    q += `<div class="cons-hint">💡 ${t.s && t.s.ru ? esc(c.ru) + " · " : ""}<b style="letter-spacing:2px;white-space:pre">${esc(hint)}</b></div>`;
    if (!ui.res) return q + `<div style="height:14px"></div>
      <input id="c-in" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="слово" value="${esc(ui.draft || "")}">
      <div class="btns"><button class="ghost" id="c-giveup">Не помню</button><button id="c-check">Проверить</button></div>`;
    const ref = t.s ? `<div class="r">${markHtml(t.s)} ${sayBtn(t.s.en)}</div>` : `<div class="r"><b>${esc(w)}</b> ${sayBtn(w)}</div>`;
    const msg = { ok: "✅ Верно!", typo: `✅ Засчитано, но есть опечатка. Правильно: <b>${esc(w)}</b>`, bad: `❌ Правильно: <b>${esc(w)}</b>${ui.ans ? `<div class="muted">Твой ответ: «${esc(ui.ans)}»</div>` : ""}` }[ui.res];
    return q + `<div class="fb ${ui.res === "bad" ? "bad" : "ok"}">${msg}${ref}<div class="muted" style="margin-top:6px">${stepNote(t)}</div></div>` + nextBtn;
  }
  function checkRecall(giveUp) {
    const t = curTask(), c = curCard(); if (!t || !c || ui.res || t.k !== "recall") return;
    const inp = document.querySelector("#c-in"), ans = giveUp ? "" : (inp ? inp.value : "").trim();
    if (!giveUp && !ans) { toast("Впиши слово или нажми «Не помню»"); return; }
    const a = norm(ans), want = norm(t.want);
    ui.ans = ans;
    if (a && a === want) ui.res = "ok";
    else if (a && want.length >= 7 && lev(a, want) <= 1) ui.res = "typo";
    else ui.res = "bad";
    if (ui.res === "bad") { if (ans) logAns(ans, t.want, t.s ? t.s.en : c.ru); finish("fail"); }
    else finish("pass");
    render();
  }

  // ----- ступень 2: переведи фразу -----
  function trTask(t, c) {
    const q = t.ru
      ? `<div class="cons-q">Переведи на английский вслух, целиком</div><div class="cons-s">${esc(t.ru)}</div>
         <div class="cons-hint">💡 ${ui.hint || ui.shown ? `со словом <b>${esc(c.en)}</b>` : `<button class="plain" id="c-hint" style="padding:4px 0">Подсказка</button>`}</div>`
      : `<div class="cons-q">Вспомни слово и скажи вслух фразу с ним</div><div class="cons-s">${esc(c.ru)}</div>
         <div class="cons-hint">Придумай свою фразу: про себя, свою жизнь или планы.</div>`;
    if (!ui.shown) return q + `<div style="height:14px"></div><button class="wide" id="c-reveal">Показать образец</button>`;
    const refs = t.refs.length ? t.refs : [];
    const model = `<div class="fb mid"><b>${esc(c.en)}</b> — ${esc(c.ru)}${refs.length ? `<div class="r">${esc(refs[0])} ${sayBtn(refs[0])}</div>` : ""}
      ${refs.length > 1 ? `<div class="muted">Тоже верно: ${refs.slice(1).map(esc).join(" · ")}</div>` : ""}</div>`;
    if (!ui.res) return q + model + `<div class="cons-q" style="margin-top:14px">Как получилось?</div>
      <div class="btns"><button class="g-bad" data-self="fail">Не смог</button><button class="g-mid" data-self="hold">С трудом</button><button class="g-ok" data-self="pass">Легко</button></div>`;
    return q + model + `<div class="fb ${ui.res === "fail" ? "bad" : "ok"}">${stepNote(t)}</div>` + nextBtn;
  }
  function selfGrade(mode) {
    const t = curTask(); if (!t || ui.res || t.k !== "tr" || !ui.shown) return;
    ui.res = mode; finish(mode); render();
  }

  // ----- итог -----
  function renderDone() {
    const r = run.res;
    const ok = r.filter(x => x.mode === "pass").length, bad = r.filter(x => x.mode === "fail").length, hold = r.filter(x => x.mode === "hold").length;
    const ups = r.filter(x => x.up), more = eligible().length;
    V().innerHTML = `<div class="box center"><div class="big">🎉</div><h2>Закрепление пройдено!</h2>
        <div class="stats" style="margin-top:12px"><div class="stat"><b>${ok}</b><span>верно</span></div><div class="stat"><b>${hold}</b><span>с трудом</span></div><div class="stat"><b>${bad}</b><span>${plural(bad, "ошибка", "ошибки", "ошибок")}</span></div></div>
        ${bad ? `<p class="muted" style="margin-bottom:0">Слова с ошибками вернутся в тренажёр завтра.</p>` : ""}</div>
      ${ups.length ? `<div class="box"><h2>Поднялись на ступень</h2>${ups.map(x => `<div class="up">${LV_ICON[x.from + 1]} <b>${esc(x.w)}</b> <span class="muted">→ ${LV[x.from + 1]}</span></div>`).join("")}</div>` : ""}
      ${more ? `<button class="wide" id="c-again">Ещё круг (${Math.min(more, sessionSize())})</button><div style="height:8px"></div>` : ""}
      <button class="wide ghost" id="c-home">Готово</button>`;
  }

  // ---------- разговор с Claude ----------
  function talkText() {
    const list = speechWords().sort((a, b) => (cons(a).at || 0) - (cons(b).at || 0)).slice(0, 10);
    return `Hi Claude! Давай поговорим по-английски (мой уровень A2+, иду к B1). Цель разговора — чтобы я сам употребил в речи вот эти слова:

${list.map(c => `- ${c.en} (${c.ru})`).join("\n")}

Правила:
1. Выбери тему, в которой эти слова естественно понадобятся (жизнь, планы, футбол, переезд, работа). Говори просто, отвечай коротко, задавай вопросы так, чтобы мне пришлось использовать эти слова. Сами слова мне не подсказывай.
2. Во время разговора ошибки не исправляй.
3. Когда я напишу «разбор»: мои ошибки → как правильно и коротко почему (по-русски). Потом отметь, какие слова из списка я употребил правильно и по смыслу.
4. В самом конце разбора дай блок кода JSON строго в таком виде (только слова, которые я употребил правильно, точно как в списке):
{"used":["слово1","слово2"]}`;
  }
  function openTalk() {
    const txt = talkText();
    $("#sheet").innerHTML = `<h2>💬 Разговор с Claude</h2>
      <p class="muted" style="margin-top:0">Скопируй и вставь в новый чат проекта English Speaking (голосом или текстом). После «разбора» загрузи ответ Claude кнопкой «📥 Вставить ответ Claude».</p>
      <textarea id="x-t" style="min-height:220px">${esc(txt)}</textarea>
      <div class="row" style="margin-top:12px"><button class="ghost" id="x-c">Закрыть</button><button id="x-copy">📋 Копировать</button></div>`;
    $("#ov").classList.add("on");
    $("#x-c").onclick = closeSheet;
    $("#x-copy").onclick = () => copyText(txt);
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); toast("Скопировано. Вставь в чат с Claude"); }
    catch (_) { const t = $("#x-t"); t.select(); document.execCommand("copy"); toast("Скопировано"); }
  }

  // ---------- неделя с Claude: экспорт ----------
  function exportText() {
    const log = (S.consLog || []).filter(e => e.at > (S.consSent || 0));
    const list = reviewCards().filter(c => cons(c).st < 2)
      .sort((a, b) => (packItems(a).length - packItems(b).length) || (lastRev(b) - lastRev(a))).slice(0, 60);
    let txt = `Привет, Claude! Это еженедельный пакет «Закрепление» из моего тренажёра английского (сайт voodyavg.github.io/english, мой уровень A2+, иду к B1).

Сделай, пожалуйста, три вещи.

1) Разбери мои ошибки из раздела «МОИ ОШИБКИ» (я по русскому смыслу вспоминал английское слово и вписывал его в предложение): что я написал → как правильно, и коротко по-русски, как не путать. В конце 2–3 главных совета.

2) Составь новый пакет: один блок кода JSON строго в таком формате (без комментариев внутри):
{"v":2,"made":"ГГГГ-ММ-ДД",
 "items":[{"w":"слово точно как в моём списке","ru":"предложение на русском","en":["основной перевод","другой верный вариант"]}],
 "again":["слова из моего списка, в которых я ошибался"],
 "new":[["слово","перевод","пример на английском"]],
 "text":{"title":"Заголовок","level":"A2-B1","topic":"тема","text":"Текст...","glossary":[["слово","перевод","форма, как в тексте"]],"questions":[["Вопрос?",["вариант 1","вариант 2","вариант 3","вариант 4"],0,"e"]]}}

Правила для items: по 2 предложения на каждое слово из списка «СЛОВА»; простые жизненные фразы на 6–14 слов, уровень A2–B1; поле "w" пиши точно как в списке; английское предложение должно содержать это слово (можно в другой форме); в "en" 2–4 верных варианта перевода, первый самый естественный.
Правила для new: 25 полезных новых слов и выражений уровня B1–B2, которых нет в моём списке (темы: жизнь и быт, переезд, работа и деньги, общение, футбол, спорт); перевод короткий; пример — простая фраза.
Правила для text: связный интересный текст недели (350–500 слов), где встречается как можно больше слов из списка; темы: футбол, шахматы, страны мира, жизненные ситуации; устойчивые выражения можно взять в {фигурные скобки}; 10 вопросов с 4 вариантами одинаковой длины, номер правильного с нуля, уровни "e", "m", "h".

СЛОВА (слово | перевод | пример | ступень):
`;
    txt += list.length ? list.map(c => [c.en, c.ru, c.ex || "—", LV[cons(c).st]].join(" | ")).join("\n") : "(слов для заданий пока нет — сделай items пустым)";
    txt += `\n\nМОИ ОШИБКИ (с прошлой отправки):\n`;
    txt += log.length ? log.map((e, i) => `${i + 1}. слово: ${e.w} (${e.ru || ""})\n   задание: ${e.q || ""}\n   я написал: «${e.a || "—"}»\n   правильно: ${e.ref || e.w}`).join("\n") : "(ошибок за неделю нет)";
    return { txt, words: list.length, answers: log.length };
  }
  function openExport() {
    const { txt, words: nw, answers } = exportText();
    S.consPending = Date.now(); save();
    $("#sheet").innerHTML = `<h2>Отправь это Claude</h2>
      <p class="muted" style="margin-top:0">Внутри: ${nw} ${plural(nw, "слово", "слова", "слов")} для новых заданий и ${answers} ${plural(answers, "ошибка", "ошибки", "ошибок")} для разбора. Скопируй, вставь в чат с Claude, а его ответ целиком загрузи кнопкой «📥 Вставить ответ».</p>
      <textarea id="x-t" style="min-height:220px">${esc(txt)}</textarea>
      <div class="row" style="margin-top:12px"><button class="ghost" id="x-c">Закрыть</button><button id="x-copy">📋 Копировать</button></div>`;
    $("#ov").classList.add("on");
    $("#x-c").onclick = closeSheet;
    $("#x-copy").onclick = () => copyText(txt);
  }

  // ---------- импорт ответа Claude (пакет недели или итог разговора) ----------
  function parsePack(text) {
    const cands = [], re = /```[a-zA-Z]*\s*([\s\S]*?)```/g; let m;
    while ((m = re.exec(text))) cands.push(m[1]);
    cands.push(text);
    for (const s of cands) {
      const a = s.indexOf("{"), b = s.lastIndexOf("}");
      if (a < 0 || b <= a) continue;
      try { const p = JSON.parse(s.slice(a, b + 1)); if (p && (Array.isArray(p.items) || p.text || Array.isArray(p.used) || Array.isArray(p.new))) return p; } catch (e) {}
    }
    throw new Error("Не нашёл в тексте блок от Claude. Скопируй ответ Claude целиком, вместе с блоком кода.");
  }
  function importPack(text) {
    const p = parsePack(text), now = Date.now();
    const byWord = new Map(S.cards.map(c => [c.en.toLowerCase().trim(), c]));
    const r = { items: 0, words: 0, unknown: [], again: 0, textTitle: "", used: [], fresh: 0 };
    // слова, употреблённые в разговоре → «в речи»
    (Array.isArray(p.used) ? p.used : []).forEach(w => {
      const c = byWord.get(String(w).toLowerCase().trim());
      if (c && cons(c).st === 2) { setCons(c, { st: 3, hits: 0, at: now }); r.used.push(c.en); }
    });
    // предложения для заданий
    const items = [], unknown = new Set();
    (Array.isArray(p.items) ? p.items : []).forEach(it => {
      if (!it || !it.w || !it.ru) return;
      const en = (Array.isArray(it.en) ? it.en : [it.en]).map(x => String(x || "").trim()).filter(Boolean);
      const w = String(it.w).trim();
      if (!en.length) return;
      if (!byWord.has(w.toLowerCase())) { unknown.add(w); return; }
      items.push({ w, ru: String(it.ru).trim(), en });
    });
    if (items.length) {
      const nw = new Set(items.map(i => i.w.toLowerCase()));
      const old = (S.pack && Array.isArray(S.pack.items) ? S.pack.items : []).filter(i => !nw.has(String(i.w).toLowerCase()));
      S.pack = { at: now, made: p.made || today(), items: old.concat(items).slice(-PACK_MAX) };
      r.items = items.length; r.words = nw.size;
    } else if (p.items || p.text) { S.pack = S.pack || { items: [] }; S.pack.at = now; }
    r.unknown = [...unknown];
    // слова с ошибками: заново на текущей ступени
    (Array.isArray(p.again) ? p.again : []).forEach(w => {
      const c = byWord.get(String(w).toLowerCase().trim()); if (!c) return;
      setCons(c, { hits: 0, next: 0 }); r.again++;
    });
    // новые слова → в банк
    if (Array.isArray(p.new)) r.fresh = window.Bank ? Bank.add(p.new) : 0;
    // текст недели → в читалку
    const tx = p.text;
    if (tx && tx.title && tx.text && String(tx.text).length > 200) {
      let rd = {}; try { rd = JSON.parse(localStorage.getItem(RKEY)) || {}; } catch (e) {}
      rd.custom = Array.isArray(rd.custom) ? rd.custom : []; rd.done = rd.done || {};
      const qs = (Array.isArray(tx.questions) ? tx.questions : []).filter(q => Array.isArray(q) && q[0] && Array.isArray(q[1]) && q[1].length >= 2 && Number.isInteger(q[2]) && q[2] >= 0 && q[2] < q[1].length)
        .map(q => [String(q[0]), q[1].map(String), q[2], ["e", "m", "h"].includes(q[3]) ? q[3] : "m"]);
      const gl = (Array.isArray(tx.glossary) ? tx.glossary : []).filter(g => Array.isArray(g) && g[0] && g[1]).map(g => g.map(String));
      r.textTitle = String(tx.title);
      rd.custom.push({ id: "week-" + now.toString(36), title: "📦 " + r.textTitle, level: String(tx.level || "A2-B1"), topic: String(tx.topic || "Текст недели"), text: String(tx.text), glossary: gl, questions: qs });
      try { localStorage.setItem(RKEY, JSON.stringify(rd)); } catch (e) { r.textTitle = ""; }
    }
    if (p.items || p.text) S.consSent = Math.max(S.consSent || 0, S.consPending || now);
    save();
    return r;
  }
  function openImport() {
    $("#sheet").innerHTML = `<h2>Ответ от Claude</h2>
      <p class="muted" style="margin-top:0">Вставь сюда ответ Claude целиком: пакет недели или разбор разговора. Нужный блок я найду сам.</p>
      <textarea id="i-t" style="min-height:200px" placeholder="Вставь сюда..."></textarea>
      <div id="i-msg"></div>
      <div class="row" style="margin-top:12px"><button class="ghost" id="i-c">Закрыть</button><button id="i-go">📥 Загрузить</button></div>`;
    $("#ov").classList.add("on");
    $("#i-c").onclick = closeSheet;
    $("#i-go").onclick = () => {
      const msg = $("#i-msg");
      try {
        const r = importPack($("#i-t").value), lines = [];
        if (r.used.length) lines.push(`💬 В речи: ${r.used.map(esc).join(", ")} 🎉`);
        if (r.items) lines.push(`${r.items} ${plural(r.items, "предложение", "предложения", "предложений")} для ${r.words} ${plural(r.words, "слова", "слов", "слов")}`);
        if (r.fresh) lines.push(`🆕 ${r.fresh} ${plural(r.fresh, "новое слово", "новых слова", "новых слов")} в банке: смотри «Новые слова» в тренажёре`);
        if (r.textTitle) lines.push(`📖 Текст недели «${esc(r.textTitle)}» добавлен в читалку`);
        if (r.again) lines.push(`🔁 ${r.again} ${plural(r.again, "слово с ошибками повторим", "слова с ошибками повторим", "слов с ошибками повторим")} заново`);
        if (r.unknown.length) lines.push(`<span class="muted">Нет в твоём списке, пропущено: ${r.unknown.map(esc).join(", ")}</span>`);
        msg.innerHTML = `<div class="fb ok">✅ Загружено.${lines.length ? "<br>" + lines.join("<br>") : " Новых данных не нашлось."}</div>`;
        $("#i-go").style.display = "none"; $("#i-c").textContent = "Готово"; $("#i-t").style.display = "none";
        render();
      } catch (e) { msg.innerHTML = `<div class="fb bad">${esc(e.message || "Ошибка в тексте")}</div>`; }
    };
  }

  // ---------- журнал ошибок ----------
  function openLog() {
    const log = (S.consLog || []).slice().reverse().slice(0, 60), sent = S.consSent || 0;
    $("#sheet").innerHTML = `<h2>Мои ошибки</h2>
      ${log.length ? log.map(e => `<div class="logi"><div class="muted">${fmtDate(e.at)} · <b style="color:var(--text)">${esc(e.w)}</b> ${e.at <= sent ? '<span class="badge">разобрано с Claude</span>' : ""}</div>
        ${e.q ? `<div class="muted">${esc(e.q)}</div>` : ""}<div class="a">«${esc(e.a || "—")}» → <b>${esc(e.ref || e.w)}</b></div></div>`).join("")
        : `<p class="muted">Пока пусто. Здесь будут слова, которые не получилось вспомнить: Claude разберёт их в конце недели.</p>`}
      <div style="height:12px"></div><button class="wide ghost" id="lg-c">Закрыть</button>`;
    $("#ov").classList.add("on");
    $("#lg-c").onclick = closeSheet;
  }

  // ---------- события ----------
  V().addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.sayText) { speak(b.dataset.sayText); return; }
    if (b.dataset.self) { selfGrade(b.dataset.self); return; }
    const id = b.id;
    if (id === "c-start" || id === "c-again") start();
    else if (id === "c-home") { run = null; render(); }
    else if (id === "c-stop") stop();
    else if (id === "c-next") next();
    else if (id === "c-check") checkRecall(false);
    else if (id === "c-giveup") checkRecall(true);
    else if (id === "c-hint") { ui.hint = true; render(); }
    else if (id === "c-reveal") { ui.shown = true; render(); const t = curTask(); if (t && t.refs[0]) speak(t.refs[0]); }
    else if (id === "c-talk") openTalk();
    else if (id === "c-exp") openExport();
    else if (id === "c-imp") openImport();
    else if (id === "c-log") openLog();
  });
  V().addEventListener("change", e => { if (e.target.id === "c-n") { S.settings.consN = +e.target.value; saveSet(); render(); } });
  V().addEventListener("input", e => { if (e.target.id === "c-in") ui.draft = e.target.value; });
  document.addEventListener("keydown", e => {
    const v = V(); if (!v || !v.classList.contains("on") || !run || $("#ov").classList.contains("on")) return;
    if (e.key === "Enter") {
      if (e.target && e.target.id === "c-in") { e.preventDefault(); checkRecall(false); return; }
      const nx = v.querySelector("#c-next"); if (nx) { e.preventDefault(); next(); return; }
      const rv = v.querySelector("#c-reveal"); if (rv) { e.preventDefault(); rv.click(); }
    }
  });

  migrate();
  window.Cons = {
    render, busy: () => !!run, available: () => eligible().length, stage: c => cons(c).st, LV, LV_ICON,
    _t: { norm, findWord, parsePack, importPack, exportText, makeTask, migrate, talkText }
  };
})();
