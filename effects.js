// effects.js — the pretty extras: weather themes, falling snow, the jingle, confetti.

// ───── Weather in Prague → one of three looks ─────
// Open-Meteo is free and needs no account. Weather codes 71–77 and 85–86 mean snow.
const PRAGUE = { lat: 50.08, lon: 14.42 };
const SNOW_CODES = [71, 73, 75, 77, 85, 86];

async function pragueWeather() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${PRAGUE.lat}&longitude=${PRAGUE.lon}` +
                `&current=temperature_2m,weather_code,snowfall&timezone=Europe%2FPrague`;
    const response = await fetch(url);
    const { current } = await response.json();
    let theme = "standard";
    if (SNOW_CODES.includes(current.weather_code) || current.snowfall > 0) theme = "snow";
    else if (current.temperature_2m <= -5) theme = "frost";
    return { theme, temperature: Math.round(current.temperature_2m) };
  } catch {
    return { theme: "standard", temperature: null };   // no internet → standard look
  }
}

// The weather only picks the colours; temperature and weather are not shown.
function applyTheme(theme) {
  document.body.className = "theme-" + theme;
  drawSky(theme);
  drawIcicles(theme === "frost");
}

// A row of icicles of different lengths hanging from the top of the screen.
function drawIcicles(show) {
  const row = document.getElementById("icicles");
  row.innerHTML = "";
  if (!show) return;
  const count = Math.ceil(window.innerWidth / 28);
  for (let i = 0; i < count; i++) {
    const icicle = document.createElement("span");
    icicle.className = "icicle";
    icicle.style.height = 14 + Math.random() * (i % 3 === 0 ? 32 : 18) + "px";
    icicle.style.width = 10 + Math.random() * 12 + "px";
    if (Math.random() < 0.5) {               // some of them drip
      const drop = document.createElement("i");
      drop.style.animationDelay = Math.random() * 6 + "s";
      icicle.appendChild(drop);
    }
    row.appendChild(icicle);
  }
}
window.addEventListener("resize", () => drawIcicles(document.body.classList.contains("theme-frost")));

// Snowflakes (snow), glittering ice crystals (frost) or a few gentle flakes (standard).
function drawSky(theme) {
  const sky = document.getElementById("sky");
  sky.innerHTML = "";
  const count = { snow: 70, frost: 30, standard: 18 }[theme];
  for (let i = 0; i < count; i++) {
    const flake = document.createElement("span");
    flake.className = theme === "frost" ? "sparkle" : "flake";
    flake.textContent = theme === "frost" ? "✦" : (Math.random() < 0.5 ? "❄" : "•");
    flake.style.left = Math.random() * 100 + "vw";
    flake.style.fontSize = (theme === "snow" ? 8 + Math.random() * 18 : 6 + Math.random() * 10) + "px";
    flake.style.animationDuration = (theme === "frost" ? 2 + Math.random() * 3 : 7 + Math.random() * 10) + "s";
    flake.style.animationDelay = -Math.random() * 15 + "s";
    if (theme === "frost") flake.style.top = Math.random() * 100 + "vh";
    sky.appendChild(flake);
  }
}

// ───── The jingle ─────
// Composed right here with the Web Audio API: an original little bell fanfare,
// so no music files and no copyright worries. iPads only allow sound after a tap,
// so unlockAudio() is called on every window tap.
let audio = null;
function unlockAudio() {
  if (!audio) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audio = new AudioContext();
  }
  if (audio.state === "suspended") audio.resume();
}

function bell(frequency, start, length = 1.6, volume = 0.18) {
  // A bell = a main tone plus a quieter, "metallic" higher tone, both fading out.
  for (const [ratio, level] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * ratio;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume * level, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length / ratio);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + length);
  }
}

function playJingle() {
  unlockAudio();
  if (!audio) return;
  const t = audio.currentTime + 0.05;
  const N = { G4: 392, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5 };
  const melody = [
    ["G4", 0], ["C5", 0.18], ["E5", 0.36], ["G5", 0.54],
    ["E5", 0.80], ["G5", 0.98], ["A5", 1.16], ["G5", 1.40],
  ];
  for (const [note, at] of melody) bell(N[note], t + at, 1.2, 0.16);
  // The final chord, then a sparkle on top.
  for (const note of ["C5", "E5", "G5", "C6"]) bell(N[note], t + 1.75, 2.8, 0.12);
  for (let i = 0; i < 6; i++) bell(N.E6 * (1 + i * 0.12), t + 2.1 + i * 0.07, 0.8, 0.05);
}

// A short "ding" when a window opens.
// A short brass fanfare for the wheel of fortune.
function playFanfare() {
  unlockAudio();
  if (!audio) return;
  const t = audio.currentTime + 0.05;
  const N = { G4: 392, C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5 };
  const notes = [["G4", 0, 0.14], ["G4", 0.16, 0.14], ["G4", 0.32, 0.14], ["C5", 0.5, 0.5],
                 ["G4", 1.05, 0.22], ["C5", 1.3, 0.22], ["E5", 1.55, 0.22], ["G5", 1.8, 1.6]];
  for (const [note, at, len] of notes) brass(N[note], t + at, len);
  for (const note of ["C5", "E5", "C6"]) brass(N[note], t + 1.8, 1.6, 0.05);
}
function brass(frequency, start, length, volume = 0.09) {
  const osc = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = frequency;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(frequency * 2, start);
  filter.frequency.linearRampToValueAtTime(frequency * 6, start + 0.08);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.04);
  gain.gain.setValueAtTime(volume, start + length * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(filter).connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + length + 0.05);
}

// One click of a spinning reel.
function playTick() {
  if (!audio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "square";
  osc.frequency.value = 1800;
  gain.gain.setValueAtTime(0.03, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.04);
}

function playDing() {
  unlockAudio();
  if (!audio) return;
  bell(1046.5, audio.currentTime + 0.02, 1.0, 0.12);
}

// ───── Little helpers for the reveal ─────
const CZK = new Intl.NumberFormat("cs-CZ");
function kc(amount) { return CZK.format(amount) + " Kč"; }

// Count a number up smoothly inside an element: 1 240 → 1 490 Kč.
function countUp(element, from, to, duration = 900) {
  const start = performance.now();
  function step(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    element.textContent = kc(Math.round(from + (to - from) * eased));
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// Confetti in Christmas colours for the finale.
function confetti(container, pieces = 90) {
  const colours = ["#e63946", "#2a9d8f", "#f4d35e", "#ffffff", "#c1121f", "#80ed99"];
  for (let i = 0; i < pieces; i++) {
    const bit = document.createElement("span");
    bit.className = "confetti";
    bit.style.left = Math.random() * 100 + "%";
    bit.style.background = colours[i % colours.length];
    bit.style.animationDelay = Math.random() * 1.2 + "s";
    bit.style.animationDuration = 2.5 + Math.random() * 2 + "s";
    bit.style.transform = `rotate(${Math.random() * 360}deg)`;
    container.appendChild(bit);
  }
}
