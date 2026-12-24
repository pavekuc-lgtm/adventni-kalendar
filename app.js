// app.js — the logic: drawing the calendar and opening windows.

// The windows are scattered like in a paper calendar. Same order for everyone.
const ORDER = [17, 5, 23, 1, 12, 29, 8, 20, 3, 26, 14, 31, 10, 6, 19, 27,
               2, 15, 24, 9, 30, 13, 4, 21, 11, 28, 7, 18, 25, 16, 22];
// These three get a bigger door (2×2). 28 small + 3 big = 40 squares,
// which fills 5×8 (iPad upright, iPhone) and 8×5 (iPad sideways) exactly.
const BIG_DAYS = [1, 24, 31];

let user = null;    // who is signed in (Supabase user), or null
let state = null;   // what get_state() returned: name, role, today, windows…
let doubleArmed = false;   // the child tapped the 2× coin; the next window opened counts twice
let finaleNext = false;
let slotNext = false;
let puzzleNext = false;    // Dana: open the Christmas Eve puzzle after window 24's reveal is closed      // open the slot machine after window 24's reveal is closed    // show the finale after the last window's reveal is closed

const grid = document.getElementById("grid");
const loginDialog = document.getElementById("login");
const revealDialog = document.getElementById("reveal");
const testerDialog = document.getElementById("tester");

// Short message at the bottom of the screen.
function toast(message, isError = false) {
  const box = document.getElementById("toast");
  box.textContent = message;
  box.classList.toggle("error", isError);
  box.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove("show"), isError ? 6000 : 3500);
}

const MONTH_DATE = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long" });
function czDate(isoDate) { return MONTH_DATE.format(new Date(isoDate + "T12:00:00")); }
function isChildLike() { return state && state.role !== "dana"; }

// ───── 1. Drawing the calendar ─────

// What a window is right now: "open", "ready" (may be opened) or "locked".
function statusOf(day) {
  if (!state) return "locked";
  const w = state.windows[day - 1];
  if (w && w.opened) return "open";
  if (state.today_day && day <= state.today_day) return "ready";
  return "locked";
}

// Dana's windows: a different golden winter / Advent / Christmas / New Year symbol every day.
const DANA_SYMBOLS = {
  1: "🕯️", 2: "❄️", 3: "🔔", 4: "🌿", 5: "👼", 6: "🍪", 7: "⛸️", 8: "☕",
  9: "🧣", 10: "📖", 11: "🦌", 12: "🍊", 13: "🌟", 14: "🧤", 15: "☃️", 16: "🍬",
  17: "🎁", 18: "🌰", 19: "🎀", 20: "🕊️", 21: "🌙", 22: "🛷", 23: "🎂", 24: "🎄",
  25: "⭐", 26: "🎶", 27: "🧸", 28: "🍷", 29: "🧁", 30: "🕰️", 31: "🎆",
};
function danaSymbol(day) { return `<span class="gold-symbol">${DANA_SYMBOLS[day]}</span>`; }

function insideOf(day) {
  const w = state && state.windows[day - 1];
  if (!w || !w.opened) return "";
  if (state.role === "dana") return danaSymbol(day);
  return `<span class="won">${kc(w.amount)}</span>` + (w.doubled ? '<span class="won-double">2×</span>' : "");
}

function renderGrid() {
  grid.innerHTML = "";
  ORDER.forEach((day, i) => {
    const door = document.createElement("button");
    const status = statusOf(day);
    door.className = `door c${i % 6} ${status}` + (BIG_DAYS.includes(day) ? " big" : "") +
                     (state && day === state.today_day ? " today" : "");
    door.dataset.day = day;
    door.setAttribute("aria-label", `Okénko ${day}`);
    door.innerHTML = `
      <span class="inside">${insideOf(day)}</span>
      <span class="front"><span class="num">${day}</span>${status === "locked" ? '<span class="lock">🔒</span>' : ""}</span>`;
    door.addEventListener("click", () => tapDoor(door, day));
    grid.appendChild(door);
  });
}

// Each person gets their own calendar name, in the heading and the browser tab.
const TITLES = {
  Michal: "Michalův adventně-novoroční kalendář 2026",
  Ondra:  "Ondrův adventně-novoroční kalendář 2026",
  Andy:   "Andy adventně-novoroční kalendář 2026",
  Dana:   "Danušky adventně-novoroční kalendář 2026",
  Pavel:  "Pavlův testovací adventně-novoroční kalendář 2026",
};
const DEFAULT_TITLE = "Adventně-novoroční kalendář 2026";
function renderTitle() {
  // The tester looking as Dana sees Dana's title, so the test looks like the real thing.
  const who = state && state.tester && state.test_view === "dana" ? "Dana" : state && state.name;
  const title = TITLES[who] || DEFAULT_TITLE;
  document.getElementById("title").textContent = title;
  document.title = title;
}

function renderTop() {
  renderTitle();
  const hello = document.getElementById("hello");
  const banner = document.getElementById("banner");
  const total = document.getElementById("total");
  banner.hidden = true;

  if (!user || !state) {
    hello.textContent = "Prosinec 2026";
    total.hidden = true;
    renderCoin();
    renderWheelToken();
    banner.textContent = "Přihlas se a otevři svoje okénko. 🎁";
    banner.hidden = false;
    return;
  }

  hello.textContent = `Ahoj ${state.vocative}! Dnes je ${czDate(state.today)}.` +
                      (state.test_date ? " (testovací datum)" : "");
  total.hidden = !isChildLike();
  document.getElementById("total-amount").textContent = kc(state.total);
  renderCoin();
  renderWheelToken();

  const today = state.today;
  let text = "";
  if (today < "2026-12-01") {
    const days = Math.round((new Date("2026-12-01T12:00:00") - new Date(today + "T12:00:00")) / 86400000);
    text = `Okénka se začnou otevírat 1. prosince. ${days === 1 ? "Už zítra!" : `Ještě ${days} ${days < 5 ? "dny" : "dní"}.`}`;
  } else if (today > "2026-12-31") {
    text = "Adventně-novoroční kalendář pro letošek skončil. Šťastný nový rok 2027! 🎆";
  } else {
    const missed = ORDER.filter(d => d < state.today_day && statusOf(d) === "ready").length;
    text = state.special || "";
    if (missed > 0) {
      const note = missed === 1 ? "Čeká na tebe i jedno starší okénko." :
                   missed < 5 ? `Čekají na tebe i ${missed} starší okénka.` :
                                `Čeká na tebe i ${missed} starších okének.`;
      text = text ? `${text} ${note}` : note;
    }
  }
  if (state.bonus && state.bonus.ready) {
    const note = "🎰 V okénku 24 na tebe čeká vánoční automat!";
    text = text ? `${text} ${note}` : note;
  }
  if (state.puzzle && state.puzzle.ready && !state.puzzle.solved) {
    const note = "🧩 V okénku 24 na tebe ještě něco čeká!";
    text = text ? `${text} ${note}` : note;
  }
  if (text) { banner.textContent = text; banner.hidden = false; }
}

function renderAccount() {
  const box = document.getElementById("account");
  if (user) {
    const initial = (state ? state.name : user.email)[0].toUpperCase();
    box.innerHTML = `<button class="avatar" id="logout" title="Odhlásit (${user.email})">${initial}</button>`;
    document.getElementById("logout").addEventListener("click", async () => {
      if (confirm("Odhlásit se?")) await logout();
    });
  } else {
    box.innerHTML = `<button class="cta small-cta" id="open-login">Přihlásit</button>`;
    document.getElementById("open-login").addEventListener("click", () => loginDialog.showModal());
  }
  // "tester" comes from the newer database functions; "role" covers an older database.
  document.getElementById("tester-button").hidden = !(state && (state.tester || state.role === "tester"));
}

function renderAll() {
  renderTop();
  renderGrid();
  renderAccount();
}

// ───── 2. The golden 2× coin (children only, once per month) ─────

const coin = document.getElementById("coin");

function renderCoin() {
  const show = Boolean(user && state && isChildLike());
  coin.hidden = !show;
  if (!show) return;
  if (state.double_used) doubleArmed = false;
  coin.classList.toggle("used", Boolean(state.double_used));
  coin.classList.toggle("armed", doubleArmed);
  coin.setAttribute("aria-pressed", String(doubleArmed));
  coin.title = state.double_used ? "Zlatý peníz 2× už je použitý"
             : doubleArmed ? "Peníz je připravený. Klepni znovu pro zrušení."
             : "Zlatý peníz: zdvojnásobí výhru v okénku, které otevřeš jako další";
}

coin.addEventListener("click", () => {
  unlockAudio();
  if (!state) return;
  if (state.double_used) { toast("Zlatý peníz 2× už jsi letos použil(a)."); return; }
  if (!doubleArmed && !ORDER.some(d => statusOf(d) === "ready")) {
    toast(state.today_day ? "Teď není žádné okénko k otevření. Peníz si schovej na zítra."
                          : "Peníz jde použít jen v prosinci, když otevíráš okénko.");
    return;
  }
  doubleArmed = !doubleArmed;
  renderCoin();
  if (doubleArmed) {
    playDing();
    toast("Peníz 2× je připravený! Výhra v okénku, které teď otevřeš, bude dvojnásobná. (Klepnutím na peníz to zrušíš.)");
  } else {
    toast("Peníz si zatím schováváš.");
  }
});

// ───── 2b. Dana's wheel of fortune (once per month) ─────

const wheelToken = document.getElementById("wheel-token");
const wheelDialog = document.getElementById("wheel");
const wheelDisc = document.getElementById("wheel-disc");
const wheelSpinButton = document.getElementById("wheel-spin");
// Muted Christmas colours, one per giver.
const GIVER_COLOURS = { Rodina: "#9b2f35", Pavel: "#2f5d46", Andy: "#b0823a", Ondra: "#3e5c76", Michal: "#6b3d5e" };
const GIVER_NAMES = { Rodina: "Celá rodina", Pavel: "Pavel", Andy: "Andy", Ondra: "Ondra", Michal: "Michal" };
let wheelAngle = 0;     // how far the wheel has turned (degrees)
let wheelSpinning = false;

function giverColour(provider) { return GIVER_COLOURS[provider] || "#6b6b6b"; }

// The wheel as a picture: one slice per prize, the first one at the top, clockwise.
function wheelSvg(items, withLabels) {
  const n = items.length, r = 100, slice = 360 / n;
  const point = deg => {
    const a = (deg - 90) * Math.PI / 180;
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  const slices = items.map((item, i) => {
    const from = (i - 0.5) * slice, to = (i + 0.5) * slice;
    const label = withLabels ? `
      <g transform="rotate(${i * slice})">
        <text y="-76" text-anchor="middle" dominant-baseline="central" font-size="17">${item.icon}</text>
        <text transform="translate(0 -44) rotate(-90)" text-anchor="middle" dominant-baseline="central"
              font-size="10" font-weight="700" fill="#fff">${escapeHtml(item.provider)}</text>
      </g>` : "";
    return `<path d="M0 0 L${point(from)} A${r} ${r} 0 0 1 ${point(to)} Z" fill="${giverColour(item.provider)}"
              stroke="#f4d58d" stroke-width="${withLabels ? 1.2 : 3}"/>${label}`;
  }).join("");
  return `<svg viewBox="-106 -106 212 212" xmlns="http://www.w3.org/2000/svg">
    <circle r="105" fill="#d9a441"/><circle r="101" fill="#7a5418"/>${slices}
    ${withLabels ? "" : '<circle r="22" fill="#d9a441"/>'}</svg>`;
}

function renderWheelToken() {
  const wheel = user && state && state.role === "dana" ? state.wheel : null;
  wheelToken.hidden = !wheel || !wheel.items || !wheel.items.length;
  if (wheelToken.hidden) return;
  const face = document.getElementById("wheel-token-face");
  if (!face.dataset.count || face.dataset.count !== String(wheel.items.length)) {
    face.innerHTML = wheelSvg(wheel.items, false);
    face.dataset.count = wheel.items.length;
  }
  wheelToken.classList.toggle("used", wheel.result != null);
  wheelToken.title = wheel.result != null ? "Kolo štěstí: už jsi točila" : "Kolo štěstí: jedno zatočení za celý měsíc";
}

function wheelItem(id) { return state.wheel.items.find(item => item.id === id); }

function showWheelWin(item) {
  document.getElementById("wheel-win-icon").textContent = item.icon;
  document.getElementById("wheel-win-text").textContent = item.text;
  document.getElementById("wheel-win-from").textContent = `Dárek od: ${GIVER_NAMES[item.provider] || item.provider}`;
  document.getElementById("wheel-win-from").style.color = giverColour(item.provider);
  document.getElementById("wheel-win").hidden = false;
}

function openWheel() {
  const wheel = state.wheel;
  const used = wheel.result != null;
  const intro = document.getElementById("wheel-intro");
  document.getElementById("wheel-win").hidden = true;
  wheelDialog.querySelectorAll(".confetti").forEach(c => c.remove());
  document.getElementById("wheel-stage").hidden = used;
  document.getElementById("wheel-legend").hidden = used;
  wheelSpinButton.hidden = used;
  if (used) {
    intro.textContent = "Kolem už se letos točilo. Tohle sis vytočila:";
    showWheelWin(wheelItem(wheel.result) || { icon: "🎁", text: "?", provider: "" });
  } else {
    wheelDisc.innerHTML = wheelSvg(wheel.items, true);
    wheelDisc.style.transition = "none";
    wheelDisc.style.transform = `rotate(${wheelAngle}deg)`;
    document.getElementById("wheel-legend").innerHTML = wheel.items.map(item =>
      `<li><span class="dot" style="background:${giverColour(item.provider)}"></span>${item.icon} ` +
      `<b>${escapeHtml(GIVER_NAMES[item.provider] || item.provider)}:</b> ${escapeHtml(item.text)}</li>`).join("");
    const open = Boolean(state.today_day);
    wheelSpinButton.disabled = !open;
    intro.textContent = open
      ? "Zatočit můžeš jen jednou za celý měsíc. Co si vytočíš, to dostaneš v den, který si sama vybereš."
      : "Kolem jde zatočit od 1. do 31. prosince 2026.";
  }
  wheelDialog.showModal();
}

wheelToken.addEventListener("click", () => { unlockAudio(); if (state && state.wheel) openWheel(); });
document.getElementById("wheel-close").addEventListener("click", () => { if (!wheelSpinning) wheelDialog.close(); });
wheelDialog.addEventListener("cancel", event => { if (wheelSpinning) event.preventDefault(); });

wheelSpinButton.addEventListener("click", async () => {
  if (wheelSpinning) return;
  unlockAudio();
  wheelSpinning = true;
  wheelSpinButton.disabled = true;
  const { data: prize, error } = await rpc("spin_wheel");
  if (error) { wheelSpinning = false; wheelSpinButton.disabled = false; toast(error, true); return; }

  // Turn so that the prize's slice ends up under the pointer at the top, after a few full turns.
  const items = state.wheel.items, slice = 360 / items.length;
  const index = Math.max(0, items.findIndex(item => item.id === prize));
  const wobble = (Math.random() - 0.5) * slice * 0.6;
  const target = -(index * slice) - wobble;
  const current = ((wheelAngle % 360) + 360) % 360;
  wheelAngle = wheelAngle - current + 360 * 6 + (((target % 360) + 360) % 360);
  void wheelDisc.offsetWidth;
  wheelDisc.style.transition = "transform 6s cubic-bezier(0.12, 0.6, 0.1, 1)";
  wheelDisc.style.transform = `rotate(${wheelAngle}deg)`;

  setTimeout(() => {
    state.wheel.result = prize;
    wheelSpinButton.hidden = true;
    playFanfare();
    showWheelWin(wheelItem(prize));
    confetti(wheelDialog, 90);
    renderWheelToken();
    // A moment later the wheel goes away and only the prize stays.
    setTimeout(() => {
      document.getElementById("wheel-stage").hidden = true;
      document.getElementById("wheel-legend").hidden = true;
      wheelSpinButton.hidden = true;
      document.getElementById("wheel-intro").textContent = "Gratulujeme! 🎉";
      wheelSpinning = false;
    }, 2500);
  }, 6200);
});

// ───── 2c. The Christmas slot machine (children, after window 24) ─────
// How it ends is decided in the database (play_bonus); the page only plays it out.

const slotDialog = document.getElementById("slot");
// The winning symbol: a computer and a phone in one picture (the prize is for either).
// What the child plays for: a prize of their own (state.bonus.prize/icon), or "a computer or a phone".
const PRIZE_ICONS = { devices: "devices.svg", computer: "computer.svg", laptop: "laptop.svg" };
let DEVICES = "", SYMBOLS = [];
function prizeName() { return (state.bonus && state.bonus.prize) || "počítač nebo mobil"; }
function setPrize() {
  const icon = PRIZE_ICONS[state.bonus && state.bonus.icon] || PRIZE_ICONS.devices;
  DEVICES = `<img class="slot-devices" src="images/${icon}" alt="${prizeName()}">`;
  SYMBOLS = [DEVICES, "🎄", "⭐", "🎁", "🔔", "🍪"];
}
const MULTIPLIERS = [1, 2, 5, 10];
const SYMBOL_H = 1;       // reels are measured in "symbols": the strip moves by whole symbols
let slotPlay = null;      // { steps, amount, total } from the database
let slotStep = 0;
let slotAmount = 0;
let slotBusy = false;

const reels = [...slotDialog.querySelectorAll(".slot-reels .reel")];
const multiReel = slotDialog.querySelector(".reel-multi");

function multiLabel(m) { return `×${m}`; }

// Fill a reel with `count` random symbols that end on `last`, and put it back to the top.
function loadReel(reel, items, last, count) {
  const strip = reel.querySelector(".strip");
  const cells = [];
  for (let i = 0; i < count - 1; i++) cells.push(items[Math.floor(Math.random() * items.length)]);
  cells.push(last);
  strip.innerHTML = cells.map(c => `<span>${c}</span>`).join("");
  strip.style.transition = "none";
  strip.style.transform = "translateY(0)";
  void strip.offsetWidth;
  return strip;
}

// Spin one reel down to its last symbol over `ms` milliseconds, clicking as it goes.
function spinReel(reel, items, last, count, ms) {
  const strip = loadReel(reel, items, last, count);
  strip.style.transition = `transform ${ms}ms cubic-bezier(0.15, 0.6, 0.25, 1)`;
  strip.style.transform = `translateY(calc(-${count - 1} * var(--cell)))`;
  const ticks = setInterval(playTick, 70);
  return new Promise(done => setTimeout(() => { clearInterval(ticks); playDing(); done(); }, ms));
}

function setMultiplier(m) {
  const strip = loadReel(multiReel, [m], m, 1);
  strip.innerHTML = `<span>${multiLabel(m)}</span>`;
}

function updateTokens() {
  const left = slotPlay ? slotPlay.steps.length - slotStep : null;
  document.getElementById("slot-tokens").textContent =
    left == null ? "" : left === 0 ? "" : `Žetony: ${"🪙".repeat(left)}`;
}

function openSlot() {
  setPrize();
  document.getElementById("slot-sub").textContent = `Hraješ o příspěvek na ${prizeName()}`;
  slotPlay = null; slotStep = 0; slotAmount = 0; slotBusy = false;
  slotDialog.querySelectorAll(".confetti").forEach(c => c.remove());
  slotDialog.classList.remove("jackpot");
  reels.forEach((r, i) => loadReel(r, SYMBOLS, SYMBOLS[i], 1));
  setMultiplier(1);
  document.getElementById("slot-amount").textContent = kc(0);
  document.getElementById("slot-note").textContent = "Zatáhni za páku a uvidíš, co padne!";
  document.getElementById("slot-pull").hidden = false;
  document.getElementById("slot-pull").disabled = false;
  document.getElementById("slot-done").hidden = true;
  updateTokens();
  slotDialog.showModal();
}

async function pullLever() {
  if (slotBusy) return;
  unlockAudio();
  slotBusy = true;
  const button = document.getElementById("slot-pull");
  button.disabled = true;
  const note = document.getElementById("slot-note");
  const amountBox = document.getElementById("slot-amount");

  if (!slotPlay) {
    const { data, error } = await rpc("play_bonus");
    if (error) { slotBusy = false; slotDialog.close(); toast(error, true); await refresh(); return; }
    slotPlay = data;
    state.bonus = { ready: false, amount: data.amount };
    state.total = data.total;
  }

  const step = slotPlay.steps[slotStep];
  const last = slotStep === slotPlay.steps.length - 1;
  slotStep++;
  updateTokens();
  note.textContent = "Točí se…";
  const before = slotAmount;

  if (step.kind === "reels") {
    // A win shows three of a kind; "nothing" (0) shows two matching and a runaway third.
    const win = step.value > 0;
    const faces = win ? [DEVICES, DEVICES, DEVICES] : [DEVICES, DEVICES, "🎄"];
    await Promise.all(faces.map((face, i) => spinReel(reels[i], SYMBOLS, face, 24 + i * 8, 1400 + i * 700)));
    slotAmount += step.value;
  } else {
    // The multiplier reel stops straight on its value; the last pull spins longer for suspense.
    const target = step.value;
    await spinReel(multiReel, MULTIPLIERS.map(multiLabel), multiLabel(target), last ? 44 : 30, last ? 4800 : 3200);
    slotAmount *= target;
  }

  if (slotAmount !== before) countUp(amountBox, before, slotAmount, last ? 1800 : 900);
  note.textContent = step.note || "";
  if (last) {
    slotDialog.classList.add("jackpot");
    playFanfare();
    confetti(slotDialog, 140);
    button.hidden = true;
    document.getElementById("slot-done").hidden = false;
    const totalBox = document.getElementById("total-amount");
    countUp(totalBox, state.total - slotPlay.amount, state.total, 2000);
    renderTop();
  } else {
    button.textContent = "🎰 Zatáhnout znovu";
    button.disabled = false;
  }
  slotBusy = false;
}

document.getElementById("slot-pull").addEventListener("click", pullLever);
document.getElementById("slot-done").addEventListener("click", () => slotDialog.close());
slotDialog.addEventListener("cancel", event => {
  // Escape only closes the machine once the game is over.
  if (!slotPlay || slotStep < slotPlay.steps.length) event.preventDefault();
});

// Christmas Eve greeting shown first; its button opens the machine.
const slotIntro = document.getElementById("slot-intro");
function openSlotIntro() {
  document.getElementById("slot-intro-title").textContent = `Veselé Vánoce, ${state.vocative}!`;
  const prize = document.getElementById("slot-intro-prize");
  if (state.bonus && state.bonus.prize) prize.innerHTML = `<strong>${escapeHtml(state.bonus.prize)}</strong>`;
  else prize.innerHTML = "elektroniku, <strong>počítač nebo mobil</strong>, podle toho, co si vybereš";
  slotIntro.showModal();
}
slotIntro.addEventListener("cancel", event => event.preventDefault());
document.getElementById("slot-intro-go").addEventListener("click", () => { slotIntro.close(); openSlot(); });
slotDialog.addEventListener("close", () => {
  document.getElementById("slot-pull").textContent = "🎰 Zatáhnout za páku";
});

// ───── 3. Opening a window ─────

async function tapDoor(door, day) {
  unlockAudio();   // iPads only allow sound after a tap

  if (!user) { loginDialog.showModal(); return; }
  if (!state) return;

  const status = statusOf(day);
  if (status === "locked") {
    door.classList.remove("shake"); void door.offsetWidth; door.classList.add("shake");
    if (state.today < "2026-12-01") toast(`Trpělivost! Okénko ${day} se otevře ${day}. prosince.`);
    else if (state.today > "2026-12-31") toast("Kalendář už skončil, okénka jsou zavřená.");
    else toast(`Okénko ${day} se otevře ${day}. prosince.`);
    return;
  }
  if (status === "open") {
    // Window 24 is the way back to the slot machine if it hasn't been played yet.
    if (day === 24 && state.bonus && state.bonus.ready) openSlotIntro();
    else if (day === 24 && state.puzzle && state.puzzle.ready && !state.puzzle.solved) openPuzzleIntro();
    else showReveal(day, false);
    return;
  }

  // Ready: ask the database (it checks the date), then swing the door open.
  door.classList.add("busy");
  const useDouble = doubleArmed && isChildLike();
  const { data, error } = await rpc("open_window", useDouble ? { p_day: day, p_double: true } : { p_day: day });
  door.classList.remove("busy");
  if (error) { toast(error, true); if (useDouble) await refresh(); return; }

  const before = state.total;
  state.windows[day - 1] = { day, opened: true, amount: data.amount, wish: data.wish, doubled: Boolean(data.doubled) };
  state.total = data.total;
  if (data.doubled || data.double_used) state.double_used = true;
  // Remember that the slot machine is waiting: if its greeting gets missed,
  // the banner shows it and tapping window 24 again opens it (no reload needed).
  if (data.bonus_ready) state.bonus = { ...(state.bonus || {}), ready: true };
  doubleArmed = false;

  door.querySelector(".inside").innerHTML = insideOf(day);
  door.querySelector(".lock")?.remove();
  door.classList.remove("ready");
  door.classList.add("open", "opening");
  playDing();

  setTimeout(() => {
    if (isChildLike()) countUp(document.getElementById("total-amount"), before, state.total);
    renderTop();
    // Day 31: children first see what the last window held (and the 2× coin, if used),
    // the finale with the whole month's total follows when they close it. Dana goes straight to her finale.
    if (day === 31 && !isChildLike()) showFinale();
    else {
      finaleNext = day === 31;
      slotNext = day === 24 && Boolean(data.bonus_ready);
      puzzleNext = day === 24 && Boolean(data.puzzle_ready);
      if (puzzleNext) state.puzzle = { ready: true, solved: false };
      showReveal(day, true);
    }
  }, 750);
}

function showReveal(day, fresh) {
  const w = state.windows[day - 1];
  document.getElementById("reveal-day").textContent = `Okénko ${day}`;
  const body = document.getElementById("reveal-body");
  if (state.role === "dana") {
    body.innerHTML = `<p class="reveal-symbol">${danaSymbol(day)}</p><p class="wish">${escapeHtml(w.wish || "")}</p>` +
      (day === 24 && state.puzzle && state.puzzle.solved
        ? `<p><button class="ghost" id="puzzle-again">🧩 Zobrazit obrázek ze skládačky</button></p>` : "");
    document.getElementById("puzzle-again")?.addEventListener("click", () => { revealDialog.close(); startPuzzle(); });
  } else {
    const base = w.doubled ? w.amount / 2 : w.amount;   // what the window held before the coin
    body.innerHTML = `
      <p class="reveal-label">${fresh ? "Dnes získáváš" : "V tomhle okénku bylo"}</p>
      <p class="reveal-amount ${w.amount >= 250 ? "jackpot" : ""}">${kc(w.amount)}</p>
      ${w.doubled ? `<p class="reveal-note reveal-double">Zlatý peníz zdvojnásobil ${kc(base)} na ${kc(w.amount)}! 🪙</p>` : ""}
      ${day === 24 && state.bonus && state.bonus.amount
        ? `<p class="reveal-note reveal-double">+ ${kc(state.bonus.amount)} z vánočního automatu 🎰</p>` : ""}
      <p class="reveal-total">Celkem máš ${kc(state.total)}</p>
      ${base === 500 ? '<p class="reveal-note">Hlavní výhra! 🎉</p>' : ""}
      ${base === 1 ? '<p class="reveal-note">Aspoň korunka do prasátka 🐷</p>' : ""}`;
  }
  revealDialog.showModal();
  if (fresh && w.amount >= 250) confetti(revealDialog, 50);
}

function showFinale() {
  const finale = document.getElementById("finale");
  const amount = document.getElementById("finale-amount");
  finale.querySelectorAll(".confetti").forEach(c => c.remove());
  if (state.role === "dana") {
    document.getElementById("finale-top").textContent = state.windows[30]?.wish || "Poslední okénko";
    amount.textContent = "Děkujeme, že jsi.";
    amount.classList.add("words");
    document.getElementById("finale-bottom").textContent = "Tvoje rodina ❤️";
  } else {
    document.getElementById("finale-top").textContent = "Tvoje výhra z adventně-novoročního kalendáře";
    amount.classList.remove("words");
    document.getElementById("finale-bottom").textContent = "Hezký Silvestr a šťastný nový rok 2027! 🎆";
    countUp(amount, 0, state.total, 2200);
  }
  finale.hidden = false;
  playJingle();
  confetti(finale, 120);
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

document.getElementById("reveal-close").addEventListener("click", () => {
  revealDialog.close();
  revealDialog.querySelectorAll(".confetti").forEach(c => c.remove());
});
// However the reveal is closed (button or Esc), the last window's finale follows.
revealDialog.addEventListener("close", () => {
  if (finaleNext) { finaleNext = false; showFinale(); }
  if (slotNext) { slotNext = false; openSlotIntro(); }
  if (puzzleNext) { puzzleNext = false; openPuzzleIntro(); }
});
document.getElementById("finale-close").addEventListener("click", () => {
  document.getElementById("finale").hidden = true;
});


// ───── 3d. Dana's Christmas Eve puzzle ─────
// After window 24 Dana gets a greeting, then puts a picture together from 16
// jigsaw pieces of different shapes. The picture (from the database) shows
// what to look for at home; the text shown at the end comes from there too.

const PUZZLE_N = 4;   // 4 × 4 = 16 pieces
const puzzleIntro = document.getElementById("puzzle-intro");
const puzzleBox = document.getElementById("puzzle");
const puzzleStage = document.getElementById("puzzle-stage");
let puzzle = null;   // { img, edges, pieces: [{ r, c, el, placed }], geometry }

function openPuzzleIntro() {
  document.getElementById("puzzle-intro-title").textContent = `Veselé Vánoce, ${state.vocative}!`;
  puzzleIntro.showModal();
}
puzzleIntro.addEventListener("cancel", event => event.preventDefault());
document.getElementById("puzzle-intro-go").addEventListener("click", () => { puzzleIntro.close(); startPuzzle(); });

// Every inner edge gets a knob pointing one way or the other, at a slightly
// different place and size, so no two pieces have the same shape.
function makeEdges() {
  const edge = () => ({ out: Math.random() < 0.5 ? 1 : -1,
                        at: 0.5 + (Math.random() - 0.5) * 0.14,
                        size: 0.17 + Math.random() * 0.07 });
  const span = n => Array.from({ length: n }, (_, i) => i);
  const h = span(PUZZLE_N - 1).map(() => span(PUZZLE_N).map(edge));   // below each row but the last
  const v = span(PUZZLE_N).map(() => span(PUZZLE_N - 1).map(edge));   // right of each column but the last
  return { h, v };
}

// One side of a piece, from (x0, y0) to (x1, y1). Bottom and left sides are
// drawn backwards (the outline goes round clockwise), so there the knob's
// place along the side is mirrored to meet the neighbour exactly.
function edgeTo(path, x0, y0, x1, y1, e, sign, backwards) {
  if (!e) { path.lineTo(x1, y1); return; }
  const L = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / L, dy = (y1 - y0) / L;
  const nx = dy, ny = -dx, k = e.out * sign, a = backwards ? 1 - e.at : e.at, s = e.size;
  const p = (u, w) => [x0 + dx * u * L + nx * w * L * k, y0 + dy * u * L + ny * w * L * k];
  path.lineTo(...p(a - 0.14, 0));
  path.bezierCurveTo(...p(a - 0.08, 0), ...p(a - 0.20, s), ...p(a, s));
  path.bezierCurveTo(...p(a + 0.20, s), ...p(a + 0.08, 0), ...p(a + 0.14, 0));
  path.lineTo(x1, y1);
}

function piecePath(r, c, cell, tab) {
  const { h, v } = puzzle.edges, path = new Path2D();
  const x = tab, y = tab, s = cell;
  path.moveTo(x, y);
  edgeTo(path, x, y, x + s, y, r > 0 ? h[r - 1][c] : null, -1);         // top
  edgeTo(path, x + s, y, x + s, y + s, c < PUZZLE_N - 1 ? v[r][c] : null, 1);       // right
  edgeTo(path, x + s, y + s, x, y + s, r < PUZZLE_N - 1 ? h[r][c] : null, 1, true);  // bottom
  edgeTo(path, x, y + s, x, y, c > 0 ? v[r][c - 1] : null, -1, true);     // left
  path.closePath();
  return path;
}

function puzzleGeometry() {
  const W = puzzleStage.clientWidth, H = puzzleStage.clientHeight;
  const wide = W > H * 1.1;
  const size = Math.floor(wide ? Math.min(H * 0.86, W * 0.5, 560) : Math.min(W * 0.86, H * 0.5, 480));
  const cell = size / PUZZLE_N, tab = Math.ceil(cell * 0.26), piece = Math.ceil(cell + 2 * tab);
  const left = wide ? Math.round(W * 0.04) : Math.round((W - size) / 2);
  const top = wide ? Math.round((H - size) / 2) : 8;
  // Where loose pieces lie: beside the board (landscape) or below it (portrait).
  const tray = wide ? { x: left + size + 16, y: 8, w: W - left - size - 24, h: H - 16 }
                    : { x: 6, y: top + size + 14, w: W - 12, h: H - top - size - 20 };
  return { W, H, size, cell, tab, piece, left, top, tray, wide };
}

function trayScale(g) {
  // Small enough that all loose pieces fit the tray in a loose grid.
  const cols = PUZZLE_N, rows = PUZZLE_N;
  return Math.max(0.45, Math.min(1, g.tray.w / cols / g.piece * 1.05, g.tray.h / rows / g.piece * 1.1));
}

function drawPiece(p, g) {
  const ratio = window.devicePixelRatio || 1;
  const canvas = p.el;
  canvas.width = g.piece * ratio; canvas.height = g.piece * ratio;
  canvas.style.width = canvas.style.height = `${g.piece}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  p.path = piecePath(p.r, p.c, g.cell, g.tab);
  ctx.save();
  ctx.clip(p.path);
  // The picture is cropped to a square in the middle.
  const img = puzzle.img, side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, g.tab - p.c * g.cell, g.tab - p.r * g.cell, g.size, g.size);
  ctx.restore();
  // Cut lines show while puzzling; the finished picture is seamless.
  if (puzzleBox.classList.contains("solved")) return;
  ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(255, 243, 214, 0.75)";
  ctx.stroke(p.path);
}

function homeOf(p, g) { return { x: g.left + p.c * g.cell - g.tab, y: g.top + p.r * g.cell - g.tab }; }

function placePiece(p, x, y, scale) {
  p.x = x; p.y = y; p.scale = scale;
  p.el.style.left = `${x}px`; p.el.style.top = `${y}px`;
  p.el.style.transform = `scale(${scale})`;
}

function scatter(g) {
  const loose = puzzle.pieces.filter(p => !p.placed).sort(() => Math.random() - 0.5);
  const s = trayScale(g), seen = g.piece * s, off = (g.piece - seen) / 2;
  const cols = Math.max(1, Math.floor(g.tray.w / (seen * 0.92)));
  const rows = Math.ceil(PUZZLE_N * PUZZLE_N / cols);
  const stepX = (g.tray.w - seen) / Math.max(1, cols - 1), stepY = (g.tray.h - seen) / Math.max(1, rows - 1);
  loose.forEach((p, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const jx = (Math.random() - 0.5) * seen * 0.15, jy = (Math.random() - 0.5) * seen * 0.15;
    const x = g.tray.x + (cols === 1 ? (g.tray.w - seen) / 2 : col * stepX) + jx - off;
    const y = g.tray.y + (rows === 1 ? 0 : row * Math.min(stepY, seen * 0.95)) + jy - off;
    placePiece(p, x, y, s);
  });
}

function layoutPuzzle() {
  const g = puzzleGeometry();
  puzzle.g = g;
  const board = document.getElementById("puzzle-board");
  Object.assign(board.style, { left: `${g.left}px`, top: `${g.top}px`, width: `${g.size}px`, height: `${g.size}px` });
  puzzle.pieces.forEach(p => {
    drawPiece(p, g);
    if (p.placed) { const h = homeOf(p, g); placePiece(p, h.x, h.y, 1); }
  });
  scatter(g);
}

async function startPuzzle() {
  const { data, error } = await rpc("get_puzzle");
  if (error) { toast(error, true); return; }
  const img = new Image();
  img.src = data.image;
  try { await img.decode(); } catch { toast("Obrázek se nepodařilo načíst.", true); return; }
  puzzleStage.querySelectorAll(".piece").forEach(el => el.remove());
  puzzleBox.classList.remove("solved");
  document.getElementById("puzzle-board").style.backgroundImage = "";
  document.querySelector(".puzzle-head").textContent = "Přetáhni dílky na správné místo";
  document.getElementById("puzzle-done").hidden = true;
  puzzle = { img, edges: makeEdges(), pieces: [] };
  for (let r = 0; r < PUZZLE_N; r++) for (let c = 0; c < PUZZLE_N; c++) {
    const el = document.createElement("canvas");
    el.className = "piece";
    puzzleStage.append(el);
    const p = { r, c, el, placed: data.solved };
    puzzle.pieces.push(p);
    el.addEventListener("pointerdown", event => grabPiece(event, p));
  }
  puzzleBox.hidden = false;
  document.body.classList.add("no-scroll");
  layoutPuzzle();
  if (data.solved) showPuzzleDone(data.found, false);
}

let topZ = 10;
function grabPiece(event, p) {
  if (p.placed || puzzleBox.classList.contains("solved")) return;
  event.preventDefault();
  unlockAudio();
  const g = puzzle.g, el = p.el;
  el.setPointerCapture(event.pointerId);
  el.style.zIndex = ++topZ;
  el.classList.add("dragging");
  // Picked up pieces grow to their real size around the finger.
  const startX = event.clientX, startY = event.clientY, baseX = p.x, baseY = p.y;
  placePiece(p, p.x, p.y, 1);
  const move = e => placePiece(p, baseX + e.clientX - startX, baseY + e.clientY - startY, 1);
  const drop = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", drop);
    el.removeEventListener("pointercancel", drop);
    el.classList.remove("dragging");
    const home = homeOf(p, g);
    if (Math.hypot(p.x - home.x, p.y - home.y) < g.cell * 0.28) {
      placePiece(p, home.x, home.y, 1);
      p.placed = true;
      el.classList.add("placed");
      el.style.zIndex = 1;
      playDing();
      if (puzzle.pieces.every(q => q.placed)) puzzleSolved();
      return;
    }
    // Keep the piece where it was dropped, inside the screen; in the tray it shrinks again.
    const x = Math.min(Math.max(p.x, -g.tab), g.W - g.piece + g.tab);
    const y = Math.min(Math.max(p.y, -g.tab), g.H - g.piece + g.tab);
    const centre = g.wide ? x + g.piece / 2 > g.tray.x : y + g.piece / 2 > g.tray.y;
    placePiece(p, x, y, centre ? trayScale(g) : 1);
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", drop);
  el.addEventListener("pointercancel", drop);
}

async function puzzleSolved() {
  puzzleBox.classList.add("solved");
  playFanfare();
  confetti(puzzleBox, 120);
  const { data, error } = await rpc("solve_puzzle");
  if (error) { toast(error, true); return; }
  state.puzzle = { ready: true, solved: true };
  renderTop();
  setTimeout(() => showPuzzleDone(data.found, true), 1200);
}

function showPuzzleDone(found, fresh) {
  puzzleBox.classList.add("solved");
  document.querySelector(".puzzle-head").textContent = "Tvůj obrázek";
  // The finished picture is shown whole, without the hairline seams between pieces.
  const board = document.getElementById("puzzle-board"), img = puzzle.img;
  const side = Math.min(img.naturalWidth, img.naturalHeight), w = puzzle.g.size;
  board.style.backgroundImage = `url("${img.src}")`;
  board.style.backgroundSize = `${w * img.naturalWidth / side}px ${w * img.naturalHeight / side}px`;
  board.style.backgroundPosition = "center";
  puzzle.pieces.forEach(p => { p.el.hidden = true; });
  document.getElementById("puzzle-done-title").textContent = fresh ? "Složeno! 🎉" : "Tvůj obrázek";
  document.getElementById("puzzle-found").textContent = found || "";
  document.getElementById("puzzle-done").hidden = false;
}

document.getElementById("puzzle-close").addEventListener("click", () => {
  puzzleBox.hidden = true;
  document.body.classList.remove("no-scroll");
  puzzleBox.querySelectorAll(".confetti").forEach(c => c.remove());
});
window.addEventListener("resize", () => { if (puzzle && !puzzleBox.hidden) layoutPuzzle(); });

// ───── 4. Loading who you are and your windows ─────

async function refresh() {
  user = await getUser();
  state = null;
  if (user) {
    const { data, error } = await rpc("get_state");
    if (error) toast(error, true);
    else { state = data; rememberWelcomeSeen(); }
  }
  renderAll();
}

// Coming back to the iPad the next morning: reload, a new window may be ready.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && user) refresh();
});

if (db) {
  db.auth.onAuthStateChange(() => setTimeout(refresh, 0));
}

// ───── 5. Signing in ─────

let passwordMode = false;
document.getElementById("login-mode").addEventListener("click", () => {
  passwordMode = !passwordMode;
  document.getElementById("login-password").hidden = !passwordMode;
  document.getElementById("login-password").required = passwordMode;
  document.getElementById("login-mode").textContent = passwordMode ? "Poslat odkaz e-mailem" : "Mám heslo";
  document.getElementById("login-submit").textContent = passwordMode ? "Přihlásit" : "Poslat odkaz";
  document.getElementById("login-msg").textContent = "";
});
document.getElementById("login-close").addEventListener("click", () => loginDialog.close());
document.getElementById("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  const message = document.getElementById("login-msg");
  const email = document.getElementById("login-email").value;
  message.textContent = passwordMode ? "Přihlašuji…" : "Posílám…";
  if (passwordMode) {
    const error = await loginWithPassword(email, document.getElementById("login-password").value);
    message.textContent = error || "";
    if (!error) loginDialog.close();
  } else {
    const error = await sendLoginLink(email);
    message.textContent = error || "Hotovo! Otevři e-mail na tomhle zařízení a klikni na odkaz.";
  }
});

// ───── 6. Tester panel (Pavel only) ─────

const themeSelect = document.getElementById("test-theme");
let weather = { theme: "standard", temperature: null };

function themeOverride() {
  try { return localStorage.getItem("theme-override") || "auto"; } catch { return "auto"; }
}
function applyCurrentTheme() {
  const override = state && (state.tester || state.role === "tester") ? themeOverride() : "auto";
  applyTheme(override === "auto" ? weather.theme : override);
}

async function loadOverview() {
  const table = document.getElementById("overview");
  const { data, error } = await rpc("overview");
  if (error) { table.innerHTML = `<tr><td>${error}</td></tr>`; return; }
  table.innerHTML = "<tr><th>Kdo</th><th>Otevřeno</th><th>Celkem</th><th>2× / kolo</th></tr>" + data.map(row =>
    `<tr><td>${row.name}${row.role === "tester" ? " (test)" : ""}</td><td>${row.opened} / 31</td>` +
    `<td>${row.role === "dana" ? "–" : kc(row.total)}</td>` +
    `<td>${row.role === "dana" ? escapeHtml(row.wheel || "ještě netočila") + (row.puzzle ? " · 🧩 složeno" : "") : row.double_used ? "použit" : "ještě má"}</td></tr>`).join("");
}

document.getElementById("tester-button").addEventListener("click", () => {
  document.getElementById("test-date").value = state.test_date || state.today;
  themeSelect.value = themeOverride();
  document.getElementById("test-view").value = state.test_view || "child";
  loadOverview();
  testerDialog.showModal();
});
document.getElementById("tester-close").addEventListener("click", () => testerDialog.close());

document.getElementById("test-date-set").addEventListener("click", async () => {
  const value = document.getElementById("test-date").value;
  if (!value) return;
  const { error } = await rpc("set_test_date", { p_date: value });
  if (error) toast(error, true); else { await refresh(); toast(`Předstírám datum ${czDate(value)}.`); }
});
document.getElementById("test-date-clear").addEventListener("click", async () => {
  const { error } = await rpc("set_test_date", { p_date: null });
  if (error) toast(error, true); else { await refresh(); toast("Zpět na skutečné datum."); }
});
document.getElementById("test-reset").addEventListener("click", async () => {
  if (!confirm("Zavřít všechna tvoje okénka? (Děti a Dany se to netýká.)")) return;
  const { error } = await rpc("reset_my_windows");
  if (error) toast(error, true); else { await refresh(); loadOverview(); toast("Tvoje okénka jsou zase zavřená."); }
});
document.getElementById("test-finale").addEventListener("click", () => {
  testerDialog.close();
  showFinale();
});
document.getElementById("test-view").addEventListener("change", async event => {
  const { error } = await rpc("set_test_view", { p_view: event.target.value });
  if (error) { toast(error, true); return; }
  await refresh();
  toast(event.target.value === "dana" ? "Teď vidíš kalendář jako Dana." : "Teď vidíš kalendář jako dítě.");
});
themeSelect.addEventListener("change", () => {
  try { localStorage.setItem("theme-override", themeSelect.value); } catch {}
  applyCurrentTheme();
});

// ───── 7. Welcome note for visitors who are not signed in ─────

const welcomeDialog = document.getElementById("welcome");

// Once someone has signed in on this device, the welcome note never shows here again,
// not even after signing out. (It's remembered in the browser, not the database:
// before sign-in the page can't know who is looking.)
function welcomeSeen() {
  try { return localStorage.getItem("welcome-seen") === "1"; } catch { return false; }
}
function rememberWelcomeSeen() {
  try { localStorage.setItem("welcome-seen", "1"); } catch {}
}
document.getElementById("welcome-close").addEventListener("click", () => welcomeDialog.close());
document.getElementById("welcome-login").addEventListener("click", () => {
  welcomeDialog.close();
  loginDialog.showModal();
});

// ───── 8. Start ─────

renderAll();
refresh().then(() => {
  applyCurrentTheme();
  // Opening a sign-in link signs you in a moment later, so only greet
  // visitors who are still signed out after the first check.
  if (!user && !welcomeSeen() && !location.hash.includes("access_token")) welcomeDialog.showModal();
});
pragueWeather().then(result => { weather = result; applyCurrentTheme(); });
if (!db) toast("Nepodařilo se načíst databázi. Je zapnutý internet?", true);
