const $ = id => document.getElementById(id);
const DECKS = window.DECKS;
const KEYS = { Spanish: "áéíóúüñ", Portuguese: "áâãàçéêíóôõú", Korean: "" };

// Browser storage can be unavailable (private tabs), so the app must work without it.
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("memorize." + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("memorize." + k, JSON.stringify(v)); } catch {} },
};

let picked = new Set((store.get("picked") || []).filter(id => DECKS.some(d => d.id === id)));
let parts = store.get("parts") || {};      // deck id -> chosen sets, e.g. [0, 2]; missing means the whole deck
let size = store.get("size") || 10;        // cards in a set
let memory = store.get("memory") || {};  // card key -> how it has gone, see "Remembering" below
let game = store.get("game");
let state = "asking";   // asking, right or wrong
let shownAt = 0, timer = 0;

/* ---------- Checking answers ---------- */

// Capitals and punctuation don't matter. Accents do.
const tidy = s => s.normalize("NFC").toLowerCase()
  .replace(/[¿?¡!."“”'‘’…()]/g, "").replace(/[\/;,]/g, " ").replace(/\s+/g, " ").trim();
const bare = s => s.normalize("NFD").replace(/\p{M}/gu, "");

function grade(card, typed) {
  const [, , accepted, need] = card;
  const tries = [tidy(typed)];
  if (need > 1) tries.push(tidy(typed.replace(/\s(or|and)\s/gi, " ")));
  const ok = accepted.map(tidy);
  if (tries.some(t => ok.includes(t))) return "right";
  if (tries.some(t => t && ok.map(bare).includes(bare(t)))) return "accents";
  return "wrong";
}

/* ---------- Remembering ---------- */

// Per card: m = misses, c = days in a row it was right first try, last = the latest of those days,
// s = review step, due = day of the next review (null once every review is passed).
const GAPS = [1, 3, 7];
const TROUBLE_MISSES = 2, CLEAN_DAYS = 3, SESSION = 30;
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
const keyOf = (d, c) => d.lang + d.hint + (d.hint && d.name) + c[0] + "|" + c[1];

const ALL = new Map();
for (const d of DECKS) for (const c of d.cards) {
  const key = keyOf(d, c);
  if (!ALL.has(key)) ALL.set(key, { key, c, lang: d.lang, deck: d.name, hint: d.hint, say: d.say });
}

function rememberMiss(key) {
  const h = memory[key] || { m: 0 };
  memory[key] = { ...h, m: h.m + 1, c: 0, s: 0, due: today() + GAPS[0] };
  store.set("memory", memory);
}

function rememberFirstTry(key) {
  const h = { m: 0, c: 0, ...memory[key] }, now = today();
  if (h.last !== now) { h.c++; h.last = now; }
  if (h.c >= CLEAN_DAYS) h.m = 0;
  if (h.due === undefined) { h.s = 0; h.due = now + GAPS[0]; }
  else if (h.due !== null && h.due <= now) { h.s++; h.due = h.s < GAPS.length ? now + GAPS[h.s] : null; }
  memory[key] = h;
  store.set("memory", memory);
}

const known = test => Object.keys(memory).filter(k => ALL.has(k) && test(memory[k]));
const dueCards = () => known(h => h.due != null && h.due <= today()).sort((a, b) => memory[a].due - memory[b].due);
const troubleCards = () => known(h => h.m >= TROUBLE_MISSES).sort((a, b) => memory[b].m - memory[a].m);

/* ---------- Choosing decks ---------- */

const chosen = d => parts[d.id] ? d.cards.filter((_, i) => parts[d.id].includes(Math.floor(i / size))) : d.cards;

function pile() {
  const keys = new Set();
  for (const d of DECKS) if (picked.has(d.id)) for (const c of chosen(d)) keys.add(keyOf(d, c));
  return [...keys].map(k => ({ ...ALL.get(k) }));
}

/* ---------- Reading aloud ---------- */

const VOICE = { Spanish: "es-MX", Portuguese: "pt-BR", Korean: "ko-KR" };

function speak(item) {
  // Drop the notes and hint letters: "esperar v" -> esperar, "feio/a" -> feio
  const text = item.c[item.say].replace(/\([^)]*\)/g, "").replace(/(\p{L}{2,})\/\p{L}{1,2}(?!\p{L})(\/\p{L}{1,2}(?!\p{L}))*/gu, "$1")
    .replace(/\//g, ", ").replace(item.say ? "" : /( \p{L})+$/u, "");
  const u = new SpeechSynthesisUtterance(text);
  u.lang = VOICE[item.lang];
  u.rate = .9;
  const voices = speechSynthesis.getVoices().map(v => [v, v.lang.replace("_", "-")]);
  const voice = voices.find(v => v[1] === u.lang) || voices.find(v => v[1].slice(0, 2) === u.lang.slice(0, 2));
  if (voice) u.voice = voice[0];
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function hearButton(b, item) {
  b.className = "hear";
  b.type = "button";
  b.setAttribute("aria-label", "Hear it");
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
  b.onclick = () => speak(item);
  b.hidden = !window.speechSynthesis || item.say === undefined;
  return b;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function buildHome() {
  const box = $("decks");
  let lang = "", group = "", chips;
  for (const d of DECKS) {
    if (d.lang !== lang) { lang = d.lang; group = ""; box.append(el("h2", "lang", lang)); }
    if (d.group !== group) {
      group = d.group;
      const members = DECKS.filter(x => x.lang === lang && x.group === group);
      const det = el("details"), sum = el("summary");
      sum.append(el("span", "name", group), el("span", "picked"));
      chips = el("div", "chips");
      det.append(sum, chips, el("div", "splits"));
      det.members = members;
      det.open = members.some(m => picked.has(m.id));
      box.append(det);
      const all = el("button", "chip all", "All");
      all.onclick = () => {
        const on = members.every(m => picked.has(m.id));
        members.forEach(m => { delete parts[m.id]; on ? picked.delete(m.id) : picked.add(m.id); });
        refreshHome();
      };
      chips.append(all);
    }
    const b = el("button", "chip", d.name);
    b.append(el("small", "", d.cards.length));
    b.dataset.id = d.id;
    b.onclick = () => { delete parts[d.id]; picked.has(d.id) ? picked.delete(d.id) : picked.add(d.id); refreshHome(); };
    chips.append(b);
  }
}

// Under a picked deck: use all of it, or split it into sets and pick some.
function splitter(d) {
  const box = el("div", "split"), line = el("p");
  const mine = parts[d.id], total = d.cards.length;
  line.append(el("span", "", `${d.name}: ${mine ? chosen(d).length + " of " + total : "all " + total}`));
  const toggle = el("button", "link", mine ? "Use all" : "Split into sets");
  toggle.onclick = () => { mine ? delete parts[d.id] : parts[d.id] = [0]; refreshHome(); };
  line.append(toggle);
  box.append(line);
  if (!mine) return box;
  const sizes = el("div", "sizes", "Cards per set");
  for (const n of [5, 10, 20, 40]) {
    const b = el("button", "", n);
    b.setAttribute("aria-pressed", n === size);
    b.onclick = () => {
      size = n;
      for (const id in parts) parts[id] = [0];
      refreshHome();
    };
    sizes.append(b);
  }
  const sets = el("div", "chips");
  for (let i = 0; i * size < total; i++) {
    const from = i * size + 1, to = Math.min(total, from + size - 1);
    const b = el("button", "chip", from === to ? from : `${from}–${to}`);
    b.setAttribute("aria-pressed", mine.includes(i));
    b.onclick = () => {
      parts[d.id] = mine.includes(i) ? mine.filter(x => x !== i) : [...mine, i];
      refreshHome();
    };
    sets.append(b);
  }
  box.append(sizes, sets);
  return box;
}

function offer(id, title, count, text) {
  $(id).hidden = !count;
  $(id).replaceChildren(el("b", "", title), text);
}

function refreshHome() {
  store.set("picked", [...picked]);
  store.set("parts", parts);
  store.set("size", size);
  document.querySelectorAll(".chip[data-id]").forEach(b => b.setAttribute("aria-pressed", picked.has(b.dataset.id)));
  document.querySelectorAll("details").forEach(d => {
    const n = d.members.filter(m => picked.has(m.id)).length;
    d.querySelector(".picked").textContent = n ? `${n} of ${d.members.length}` : "";
    d.querySelector(".all").textContent = n === d.members.length ? "None" : "All";
    d.querySelector(".splits").replaceChildren(...d.members.filter(m => picked.has(m.id) && m.cards.length > 5).map(splitter));
  });
  const n = pile().length;
  $("start").disabled = !n;
  $("start").textContent = n ? `Start ${n} card${n === 1 ? "" : "s"}` : "Choose a deck";
  $("learn").hidden = !n;
  const due = dueCards().length, hard = troubleCards().length;
  const upTo = n => n > SESSION ? `, ${SESSION} at a time` : "";
  offer("resume", "Keep going", game, game && `${game.done} of ${game.size} done`);
  offer("review", "Daily review", due, `${due} card${due === 1 ? "" : "s"} due${upTo(due)}`);
  offer("trouble", "Trouble words", hard, `${hard} you keep missing${upTo(hard)}`);
}

function show(id) {
  for (const s of ["home", "choose", "study", "quiz", "done"]) $(s).hidden = s !== id;
  scrollTo(0, 0);
}

/* ---------- Learn first ---------- */

// Tick the words to learn, then see BATCH of them with answers and get quizzed on those right away.
// Once every batch is done, all of the words are tested together, and only that test is remembered.
const BATCH = 5;
let options = [];

function choose() {
  options = pile();
  const boxes = options.map(item => {
    const row = el("label", "word"), box = el("input"), text = el("span", "", item.c[0]);
    box.type = "checkbox";
    box.checked = !memory[item.key];
    box.onchange = countWords;
    text.append(el("small", "", [item.c[4], item.c[1]].filter(Boolean).join(" · ")));
    row.append(box, text);
    item.box = box;
    return row;
  });
  $("words").replaceChildren(...boxes);
  countWords();
  show("choose");
}

const ticked = () => options.filter(o => o.box.checked);

function countWords() {
  const n = ticked().length;
  $("go").disabled = !n;
  $("go").textContent = n ? `Learn ${n} word${n === 1 ? "" : "s"}` : "Tick some words";
  $("flip").textContent = n === options.length ? "Untick all" : "Tick all";
}

function flip() {
  const on = ticked().length < options.length;
  options.forEach(o => o.box.checked = on);
  countWords();
}

function learn() {
  const words = ticked().map(({ box, ...item }) => item);
  if (!words.length || !mayDrop()) return;
  latest = () => words.map(w => ({ ...w }));
  game = newGame([], words.length * 2);
  game.mixed = new Set(words.map(w => w.lang)).size > 1;
  Object.assign(game, { words, queue: words.slice() });
  play();
}

function study() {
  store.set("game", game);
  const left = game.queue.length + game.study.length;
  $("where").textContent = `${game.words.length - left + 1}–${game.words.length - game.queue.length} of ${game.words.length}`;
  $("batch").replaceChildren(...game.study.map(item => {
    const row = el("div", "pairing"), text = el("div");
    text.append(el("b", "", item.c[item.say]), (item.c[4] ? item.c[4] + " · " : "") + item.c[1 - item.say] + (item.hint ? ` (${item.deck.toLowerCase()})` : ""));
    row.append(text, hearButton(el("button"), item));
    return row;
  }));
  $("answer").blur();
  show("study");
}

function quizBatch() {
  // Just seen, so these don't count as knowing or missing a word yet.
  deal(shuffle(game.study.map(w => ({ ...w, fresh: true }))));
  game.study = null;
  play();
}

/* ---------- The quiz ---------- */

// Go through the pile, set aside every miss, then repeat with just those until none are left.
// A missed card has to be right twice, in two different rounds, before it leaves.
let latest = pile;   // what "Go again" deals

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const mayDrop = () => !game || confirm(`Drop your unfinished session? (${game.done} of ${game.size} done)`);
const newGame = (round, size) => ({ round, pos: 0, missed: [], turn: 1, size, done: 0, total: 0, wrong: 0, ms: 0 });
const deal = round => Object.assign(game, { round, pos: 0, missed: [], turn: 1 });

function start(source) {
  const round = source();
  if (!round.length) return home();
  if (!mayDrop()) return;
  latest = source;
  game = newGame(shuffle(round), round.length);
  game.mixed = new Set(round.map(x => x.lang)).size > 1;
  play();
}

function play() {
  if (game.study) return study();
  show("quiz");
  ask();
}

function ask() {
  clearTimeout(timer);
  if (game.pos >= game.round.length) {
    if (game.missed.length) Object.assign(game, { round: game.missed, missed: [], pos: 0, turn: game.turn + 1 });
    else if (game.queue?.length) {
      game.study = game.queue.splice(0, BATCH);
      return study();
    } else if (game.queue) {
      game.queue = null;
      deal(shuffle(game.words.map(w => ({ ...w }))));
    } else return finish();
  }
  store.set("game", game);
  const item = game.round[game.pos], { c, lang, deck, hint } = item;
  state = "asking";
  $("form").className = "";
  $("question").textContent = c[0];
  $("question").className = c[0].length > 60 ? "long" : "";
  $("meta").textContent = [game.mixed && lang, deck, hint, c[3] > 1 && `${c[3]} answers needed`].filter(Boolean).join(" · ");
  $("answer").value = "";
  $("feedback").textContent = game.pos ? "" : game.turn > 1 ? `Round ${game.turn}: ${game.round.length} left`
    : game.words && !game.queue ? "Now all of them together" : "";
  hearButton($("hear"), item);
  if (item.say) $("hear").hidden = true;   // it would give the answer away
  $("override").hidden = true;
  $("check").textContent = "Show me";
  if ($("keys").dataset.lang !== lang) {
    $("keys").dataset.lang = lang;
    $("keys").replaceChildren(...[...KEYS[lang]].map(ch => {
      const b = el("button", "", ch);
      b.type = "button";
      b.onclick = () => insert(ch);
      return b;
    }));
  }
  score();
  shownAt = Date.now();
  $("answer").focus({ preventScroll: true });
}

function insert(ch) {
  if (state !== "asking") return;
  const a = $("answer");
  a.setRangeText(ch, a.selectionStart, a.selectionEnd, "end");
  a.focus({ preventScroll: true });
  typed();
}

let lastTyped = "", undo = null;
function typed() {
  if (state !== "asking") { $("answer").value = lastTyped; return; }
  $("check").textContent = $("answer").value.trim() ? "Check" : "Show me";
}

function score() {
  const acc = game.total ? ` · ${Math.round((game.total - game.wrong) / game.total * 100)}%` : "";
  $("score").textContent = `${game.done}/${game.size}${acc}`;
  $("fill").style.width = game.done / game.size * 100 + "%";
}

function submit() {
  if (state !== "asking") return ask();
  const value = $("answer").value;
  if (!value.trim() && Date.now() - shownAt < 500) return;   // stray second tap
  const item = game.round[game.pos];
  const result = grade(item.c, value);
  lastTyped = value;
  game.ms += Math.min(Date.now() - shownAt, 120000);
  game.total++;
  game.pos++;
  if (item.say) $("hear").hidden = !window.speechSynthesis;
  if (result === "right") return markRight(item);
  state = "wrong";
  undo = { need: item.need, tried: item.tried, memory: memory[item.key] };
  item.need = 2;
  item.tried = true;
  if (item.key && !item.fresh) rememberMiss(item.key);
  game.wrong++;
  game.missed.push(item);
  $("form").className = "wrong";
  $("feedback").replaceChildren(result === "accents" ? "Check the accents" : "Not quite", el("b", "", item.c[1]), item.c[4] ? `Say it: ${item.c[4]}` : "");
  $("check").textContent = "Next";
  $("override").hidden = result === "accents" || !value.trim();
  store.set("game", game);
  score();
}

function markRight(item) {
  state = "right";
  if (!item.tried && item.key && !item.fresh) rememberFirstTry(item.key);
  item.tried = true;
  item.need = (item.need || 1) - 1;
  if (item.need) game.missed.push(item);
  else game.done++;
  $("form").className = "right";
  $("feedback").textContent = item.need ? "Correct. One more time next round." : "Correct";
  if (item.c[4]) $("feedback").append(` · ${item.c[4]}`);
  $("check").textContent = "Next";
  $("override").hidden = true;
  store.set("game", game);
  score();
  timer = setTimeout(ask, 700);
}

function override() {
  if (state !== "wrong") return;
  const item = game.missed.pop();
  game.wrong--;
  item.need = undo.need;
  item.tried = undo.tried;
  if (item.key && !item.fresh) {
    if (undo.memory) memory[item.key] = undo.memory;
    else delete memory[item.key];
    store.set("memory", memory);
  }
  markRight(item);
}

function finish() {
  const { ms, total, wrong } = game, size = game.words ? game.words.length : game.size;
  const mins = Math.floor(ms / 60000), secs = Math.round(ms % 60000 / 1000);
  $("summary").textContent = size === 1 ? "You got it." : `You got all ${size}.`;
  $("stats").textContent = `${Math.round((total - wrong) / total * 100)}% accuracy in ${mins ? mins + " min " : ""}${secs} sec`;
  game = null;
  store.set("game", null);
  $("again").hidden = !latest().length;
  $("answer").blur();
  show("done");
}

function home() {
  clearTimeout(timer);
  refreshHome();
  show("home");
}

$("start").onclick = () => start(pile);
$("again").onclick = () => start(latest);
$("review").onclick = () => start(() => dueCards().slice(0, SESSION).map(k => ({ ...ALL.get(k) })));
$("trouble").onclick = () => start(() => troubleCards().slice(0, SESSION).map(k => ({ ...ALL.get(k) })));
$("resume").onclick = play;
$("learn").onclick = choose;
$("flip").onclick = flip;
$("go").onclick = learn;
$("ready").onclick = quizBatch;
$("unchoose").onclick = $("unstudy").onclick = home;
$("quit").onclick = $("back").onclick = home;
$("override").onclick = override;
$("answer").oninput = typed;
$("form").onsubmit = e => { e.preventDefault(); submit(); };
// Keep the phone keyboard open when a button is tapped.
$("form").addEventListener("pointerdown", e => { if (e.target.closest("button")) e.preventDefault(); });
$("form").addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });

buildHome();
home();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
