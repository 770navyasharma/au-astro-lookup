/**
 * AI Astro Lookup: private data service for the dashboard page (no keys, no GitHub data).
 *
 * The page (on GitHub Pages: design code only) signs the viewer in with plain "Sign in with
 * Google" (name + email only), then sends Google's sign-in token here. This script:
 *   1. asks Google to confirm the token is genuine, unexpired and made for our page,
 *   2. checks that email is the owner, an editor or a viewer of astro-data.json in Drive,
 *   3. only then returns the numbers, straight from Google to the viewer's browser.
 * So who sees the dashboard is still decided by sharing astro-data.json in Drive.
 *
 * Deploy > New deployment > Web app: "Execute as: Me", "Who has access: Anyone".
 * ("Anyone" only lets the page reach this script; every request still needs a valid
 *  Google sign-in from a shared email, otherwise it gets nothing.)
 */
const CLIENT_ID = '214784031719-975pkko5u84g9id80227nr8kohivr5hm.apps.googleusercontent.com';
const DATA_FILE_ID = '1nh53vEOxZpUH5AYsoXq8-yCbvG3rplNh';     // astro-data.json
const METHOD_FILE_ID = '1hM6ZWJyzHkK9K-HcWs-VtfH8mCPA5UJ6';   // astro-how-the-numbers-are-made.md

function doPost(e) { return handle(e && e.postData ? JSON.parse(e.postData.contents || '{}') : {}); }
function doGet() { return reply({ status: 400, error: 'Open the dashboard page instead.' }); }

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle(req) {
  try {
    const email = verifiedEmail(req.token);
    if (!email) return reply({ status: 401, error: 'Sign-in expired or not valid. Sign in again.' });
    const fileId = req.file === 'method' ? METHOD_FILE_ID : DATA_FILE_ID;
    if (!isShared(email, fileId)) return reply({ status: 403, email: email });
    return reply({ status: 200, email: email, body: DriveApp.getFileById(fileId).getBlob().getDataAsString('UTF-8') });
  } catch (err) {
    console.error(err);
    return reply({ status: 500, error: 'Server error, try again.' });
  }
}

/** Google checks the sign-in token for us. Returns the email, or null. */
function verifiedEmail(token) {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  const t = JSON.parse(r.getContentText());
  const ok = t.aud === CLIENT_ID && (t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com')
    && String(t.email_verified) === 'true' && Number(t.exp) * 1000 > Date.now() && t.email;
  if (!ok) return null;
  const email = String(t.email).toLowerCase();
  const ttl = Math.min(300, Math.floor(Number(t.exp) - Date.now() / 1000));
  if (ttl > 0) cache.put(key, email, ttl);
  return email;
}

/** Is this email the owner, an editor or a viewer of the Drive file? (kept 5 minutes) */
function isShared(email, fileId) {
  const cache = CacheService.getScriptCache(), key = 'acl_' + fileId;
  let list = cache.get(key);
  if (!list) {
    const f = DriveApp.getFileById(fileId), emails = [];
    const add = function (u) { const m = u && u.getEmail(); if (m) emails.push(m.toLowerCase()); };
    add(f.getOwner());
    f.getEditors().forEach(add);
    f.getViewers().forEach(add);
    list = JSON.stringify(emails);
    cache.put(key, list, 300);
  }
  return JSON.parse(list).indexOf(email) >= 0;
}

/** Run once from the editor to check: lists who can see the dashboard. */
function whoCanSee() {
  CacheService.getScriptCache().remove('acl_' + DATA_FILE_ID);
  isShared('nobody', DATA_FILE_ID);
  console.log('People who will see the dashboard: ' + CacheService.getScriptCache().get('acl_' + DATA_FILE_ID));
}
