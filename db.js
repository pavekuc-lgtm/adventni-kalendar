// db.js — everything that talks to Supabase (our database) lives here.
//
// These two values are public on purpose: the database only answers through
// a few functions that check who is asking and what day it is
// (see supabase/schema.sql), so the key alone reveals nothing.
const SUPABASE_URL = "https://juyldjetmdghngblniyi.supabase.co";
const SUPABASE_KEY = "sb_publishable_crxRY1gLmPt9DyOoR7KJsw_AxVVTzNg";

const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// Turn database error codes into friendly Czech sentences.
const ERRORS = {
  not_family: "Tento e-mail v rodinném kalendáři není.",
  closed:     "Okénka jdou otevírat jen od 1. do 31. prosince 2026.",
  not_yet:    "Tohle okénko ještě nejde otevřít. Žádné podvádění! 😉",
  only_tester:"Tohle může jen tester.",
  double_used:"Zlatý peníz 2× už je použitý.",
  only_dana:  "Kolo štěstí je jen pro Danu.",
  wheel_closed:"Kolem jde zatočit jen od 1. do 31. prosince 2026.",
  wheel_used: "Kolem už se letos točilo.",
  bonus_not_ready:"Vánoční automat už jsi hrál(a), nebo ještě není otevřené okénko 24.",
  puzzle_not_ready:"Skládačka se otevře s okénkem 24.",
  wheel_empty:"Na kole zatím nejsou žádná pole.",
};
function friendly(error) {
  const text = error.message || String(error);
  for (const code in ERRORS) if (text.includes(code)) return ERRORS[code];
  if (text.includes("Database error saving new user")) return ERRORS.not_family;
  return "Něco se pokazilo: " + text;
}

// Call one of our database functions. Returns { data } or { error: "Czech text" }.
async function rpc(name, args = {}) {
  if (!db) return { error: "Nepodařilo se připojit k databázi. Je zapnutý internet?" };
  const { data, error } = await db.rpc(name, args);
  return error ? { error: friendly(error) } : { data };
}

async function getUser() {
  if (!db) return null;
  const { data } = await db.auth.getSession();
  return data.session ? data.session.user : null;
}

// Send a sign-in link to an e-mail address. Clicking it brings you back here, signed in.
async function sendLoginLink(email) {
  const { error } = await db.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  return error ? friendly(error) : null;
}

// Backup way in: e-mail + password (only if Pavel set a password in Supabase).
async function loginWithPassword(email, password) {
  const { error } = await db.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  return error ? friendly(error) : null;
}

async function logout() {
  await db.auth.signOut();
}
