// ---------- Encrypted Dropbox sync ----------
// Your data is encrypted on the device (AES-256-GCM, key from your passphrase via PBKDF2-SHA256) and stored as one file
// in this app's private Dropbox app folder. Dropbox only ever sees ciphertext. Each device merges on open and after changes.
// Uses globals: $, $$, esc, entries, store, foodLib, saveLib, settings, saveSettings, toast, render, renderFood, renderPlan.

const SYNC_KEY = 'healthlog.sync';           // device-only: app key, tokens, derived key, last-sync snapshot
const SYNC_PATH = '/healthlog-data.enc';
const PBKDF2_ITER = 310000;
let sync = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; } })();
const saveSync = () => localStorage.setItem(SYNC_KEY, JSON.stringify(sync));

// ----- base64 helpers
const b64 = buf => { // in chunks: spreading a large log into one call overflows the call stack
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
};
const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));

// ----- crypto
async function deriveKey(passphrase, saltB64) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(saltB64), iterations: PBKDF2_ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
const importKey = rawB64 => crypto.subtle.importKey('raw', unb64(rawB64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
async function encryptObj(obj, key, saltB64) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: PBKDF2_ITER, salt: saltB64, iv: b64(iv), ct: b64(ct) });
}
async function decryptObj(text, key) {
  const f = JSON.parse(text);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, key, unb64(f.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

// ----- Dropbox OAuth (PKCE, no redirect: Dropbox shows a code to paste back)
async function startAuth() {
  const appKey = $('#sy-appkey').value.trim(); if (!appKey) return toast('Paste your Dropbox app key first');
  const verifier = b64url(rand(48));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sync.appKey = appKey; sync.verifier = verifier; saveSync();
  const url = `https://www.dropbox.com/oauth2/authorize?client_id=${encodeURIComponent(appKey)}&response_type=code&code_challenge=${challenge}&code_challenge_method=S256&token_access_type=offline`;
  window.open(url, '_blank');
  $('#sy-step2').style.display = '';
}
async function finishAuth() {
  const code = $('#sy-code').value.trim(), pass = $('#sy-pass').value;
  if (!code && !sync.refresh) return toast('Paste the code Dropbox showed you');
  if (pass.length < 8) return toast('Use a passphrase of at least 8 characters');
  syncStatus('Connecting…');
  try {
    if (!sync.refresh) { // first time: swap the code for tokens (kept if the passphrase is then wrong, so you can just retry it)
      const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ code, grant_type: 'authorization_code', client_id: sync.appKey, code_verifier: sync.verifier }) });
      const j = await r.json(); if (!j.access_token) { delete sync.verifier; saveSync(); throw new Error(j.error_description || 'Dropbox refused the code. Tap Connect Dropbox again.'); }
      sync.access = j.access_token; sync.refresh = j.refresh_token; sync.expires = Date.now() + (j.expires_in || 14400) * 1000 - 60000; delete sync.verifier; saveSync();
    }
    // Existing file: check passphrase against it. New: create the salt.
    const existing = await dbxDownload();
    if (existing) {
      const salt = JSON.parse(existing.text).salt; const key = await deriveKey(pass, salt);
      try { await decryptObj(existing.text, key); } catch { throw new Error('That passphrase does not open the data already in Dropbox. Use the same passphrase as on your other device.'); }
      sync.salt = salt; sync.key = b64(await crypto.subtle.exportKey('raw', key));
    } else {
      sync.salt = b64(rand(16)); sync.key = b64(await crypto.subtle.exportKey('raw', await deriveKey(pass, sync.salt)));
    }
    sync.on = true; saveSync(); $('#sy-pass').value = ''; $('#sy-code').value = '';
    renderSyncCard(); await syncNow(true);
  } catch (e) { syncStatus(''); toast(e.message || 'Could not connect'); renderSyncCard(); }
}
async function token() {
  if (sync.access && Date.now() < sync.expires) return sync.access;
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: sync.refresh, client_id: sync.appKey }) });
  const j = await r.json(); if (!j.access_token) throw new Error('Dropbox sign-in expired. Disconnect and connect again.');
  sync.access = j.access_token; sync.expires = Date.now() + (j.expires_in || 14400) * 1000 - 60000; saveSync(); return sync.access;
}
async function dbxDownload() {
  const r = await fetch('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Dropbox-API-Arg': JSON.stringify({ path: SYNC_PATH }) } });
  if (r.status === 409) return null; // not found yet
  if (!r.ok) throw new Error(`Dropbox download failed (${r.status})`);
  const meta = JSON.parse(r.headers.get('Dropbox-API-Result') || '{}');
  return { text: await r.text(), rev: meta.rev };
}
async function dbxUpload(text, rev) {
  const mode = rev ? { '.tag': 'update', update: rev } : { '.tag': 'add' };
  const r = await fetch('https://content.dropboxapi.com/2/files/upload', { method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify({ path: SYNC_PATH, mode, autorename: false, mute: true }) }, body: text });
  if (r.status === 409) return { conflict: true };
  if (!r.ok) throw new Error(`Dropbox upload failed (${r.status})`);
  return { rev: (await r.json()).rev };
}

// ----- merge
// Deletions are detected against the ids both sides had at the last successful sync.
const stamp = e => e.savedAt || e.when || e.date || '';
function mergeAll(remote) {
  const last = new Set(sync.lastIds || []), lastFoods = new Set(sync.lastFoods || []);
  const L = new Map(entries.map(e => [e.id, e])), R = new Map((remote.entries || []).map(e => [e.id, e]));
  const out = [];
  new Set([...L.keys(), ...R.keys()]).forEach(id => {
    const l = L.get(id), r = R.get(id);
    if (l && r) { // newest wins; on a tie both devices must pick the same copy
      const a = stamp(l), b = stamp(r);
      out.push(b > a || (a === b && JSON.stringify(r) > JSON.stringify(l)) ? r : l);
    }
    else if (l) { if (!last.has(id)) out.push(l); }      // only here: new locally, or deleted on the other device
    else if (r) { if (!last.has(id)) out.push(r); }      // only there: new remotely, or deleted here
  });
  out.sort((a, b) => (a.when || a.date || '').localeCompare(b.when || b.date || ''));
  const lib = {};
  new Set([...Object.keys(foodLib), ...Object.keys(remote.foodLib || {})]).forEach(id => {
    const l = foodLib[id], r = (remote.foodLib || {})[id];
    if (l && r) lib[id] = (r._ts || 0) > (l._ts || 0) ? r : l;
    else if (l) { if (!lastFoods.has(id)) lib[id] = l; }
    else if (r) { if (!lastFoods.has(id)) lib[id] = r; }
  });
  const st = (remote.settings?._ts || 0) > (settings._ts || 0) ? remote.settings : settings;
  return { entries: out, foodLib: lib, settings: st };
}

// ----- sync
let syncing = false, again = false, timer = null;
function syncStatus(t) { const el = $('#sy-status'); if (el) el.textContent = t; }
async function syncNow(manual) {
  if (!sync.on) return;
  if (syncing) { again = true; return; }
  syncing = true; syncStatus('Syncing…');
  try {
    const key = await importKey(sync.key);
    for (let attempt = 0; attempt < 3; attempt++) {
      const remoteFile = await dbxDownload();
      const remote = remoteFile ? await decryptObj(remoteFile.text, key) : { entries: [], foodLib: {}, settings: {} };
      const m = mergeAll(remote);
      // apply locally
      entries = m.entries; store(entries, true);
      foodLib = m.foodLib; localStorage.setItem(FOODLIB_KEY, JSON.stringify(foodLib));
      settings = m.settings; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      // Remember exactly what is uploaded: anything saved while the upload runs must not look "already synced".
      const sentIds = entries.map(e => e.id), sentFoods = Object.keys(foodLib);
      const text = await encryptObj({ entries, foodLib, settings, savedBy: navigator.userAgent.slice(0, 60), savedAt: new Date().toISOString() }, key, sync.salt);
      const up = await dbxUpload(text, remoteFile?.rev);
      if (up.conflict) continue; // someone else wrote in between: download and merge again
      sync.lastIds = sentIds; sync.lastFoods = sentFoods; sync.lastSync = new Date().toISOString(); saveSync();
      break;
    }
    refreshAll();
    syncStatus(`Synced ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${entries.length} entries`);
    if (manual) toast('Synced');
  } catch (e) {
    syncStatus(`Not synced: ${e.message || e}`);
    if (manual) toast(e.name === 'OperationError' ? 'Could not decrypt. Wrong passphrase?' : (e.message || 'Sync failed'));
  } finally {
    syncing = false; if (again) { again = false; setTimeout(syncNow, 500); }
  }
}
function refreshAll() {
  try { render(); } catch { }
  try { if (typeof renderFood === 'function') renderFood(); } catch { }
  try { if (typeof renderPlan === 'function') renderPlan(); } catch { }
  try { if (typeof loadProfileForm === 'function') loadProfileForm(); } catch { }
}
// Called after any local save; batches changes into one sync a few seconds later.
window.afterSave = () => { if (!sync.on) return; clearTimeout(timer); timer = setTimeout(syncNow, 4000); syncStatus('Changes waiting to sync…'); };

function disconnect() {
  if (!confirm('Disconnect this device from Dropbox sync? Your data stays on this device and in Dropbox.')) return;
  sync = { appKey: sync.appKey }; saveSync(); renderSyncCard(); toast('Disconnected');
}

// ----- UI
function renderSyncCard() {
  const on = !!sync.on;
  $('#sy-off').style.display = on ? 'none' : ''; $('#sy-on').style.display = on ? '' : 'none';
  if (!on) { $('#sy-appkey').value = sync.appKey || ''; $('#sy-step2').style.display = sync.verifier || sync.refresh ? '' : 'none';
    $('#sy-code').parentElement.querySelectorAll('#sy-code, #sy-code-label').forEach(el => el.style.display = sync.refresh ? 'none' : ''); }
  else syncStatus(sync.lastSync ? `Last synced ${new Date(sync.lastSync).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}` : 'Not synced yet');
}
$('#sy-connect').onclick = startAuth;
$('#sy-finish').onclick = finishAuth;
$('#sy-now').onclick = () => syncNow(true);
$('#sy-disconnect').onclick = disconnect;
document.addEventListener('visibilitychange', () => { if (!sync.on) return; if (document.visibilityState === 'visible') syncNow(); else if (timer) { clearTimeout(timer); syncNow(); } });
renderSyncCard();
if (sync.on) syncNow();
