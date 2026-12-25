// Scenario leaderboard: fastest completions, with time added for hints and mistakes.
//
// Where entries are kept:
//  - shared: when the site is served by tools/leaderboard_server.py (e.g. on a lab PC), entries go to its
//    /api/leaderboard, so a whole class shares one board;
//  - local: anywhere else (GitHub Pages, the artifact), entries stay in this browser (localStorage), which
//    suits one lab PC or a projector demo.
// Only completed runs are added, and only under a name the student types (a nickname or initials).

export const PENALTY = { hint: 30000, mistake: 60000 };            // ms added per hint / per mistake
// most boards: the fastest wins. On Call sends `pct`, its uptime in hundredths of a percent: the highest wins
export const scoreOf = e => e.pct != null ? (10000 - e.pct) * 1000 : e.ms + e.hints * PENALTY.hint + e.mistakes * PENALTY.mistake;
export const fmt = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export const show = e => e.pct != null ? (Math.floor(e.pct / 10) / 10).toFixed(1) + '%' : fmt(e.score ?? scoreOf(e));       // a score as people read it

const KEY = 'srooms-leaderboard-v1', PING = 'srooms-leaderboard-ping', NAME = 'srooms-leaderboard-name';
const API = new URL('../api/leaderboard', import.meta.url).href;   // beside the site root

const readLocal = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const writeLocal = a => { try { localStorage.setItem(KEY, JSON.stringify(a.slice(-2000))); } catch (e) {} };
const ping = () => { try { localStorage.setItem(PING, String(Date.now())); } catch (e) {} };   // tells other open pages to refresh

let shared = null;                                                   // null = not checked yet
async function isShared() {
  if (shared !== null) return shared;
  try { const r = await fetch(API, { cache: 'no-store' }); shared = r.ok && (r.headers.get('content-type') || '').includes('json'); }
  catch (e) { shared = false; }
  return shared;
}
export const mode = async () => (await isShared()) ? 'shared' : 'local';

export function cleanName(s) { return String(s || '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24); }
export const lastName = () => { try { return localStorage.getItem(NAME) || ''; } catch (e) { return ''; } };

export async function all() {
  if (await isShared()) { try { const r = await fetch(API, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) {} }
  return readLocal();
}
// ranked entries for one scenario (or all), best first
export async function board(scenario) {
  const a = (await all()).filter(e => !scenario || e.scenario === scenario);
  return a.map(e => ({ ...e, score: scoreOf(e) })).sort((x, y) => x.score - y.score || x.ms - y.ms || String(x.date).localeCompare(String(y.date)));
}
export async function add(entry) {
  const e = { ...entry, name: cleanName(entry.name), date: new Date().toISOString(), id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
  if (!e.name) throw new Error('name');
  try { localStorage.setItem(NAME, e.name); } catch (err) {}
  if (await isShared()) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) });
    if (!r.ok) throw new Error('The leaderboard server refused the entry.');
  } else writeLocal([...readLocal(), e]);
  ping();
  const b = await board(e.scenario);
  return { entry: e, rank: b.findIndex(x => x.id === e.id) + 1, of: b.length, top: b.slice(0, 5) };
}
// clear: the local board, or the shared one with the key the server was started with
export async function clear(key) {
  if (await isShared()) {
    const r = await fetch(API, { method: 'DELETE', headers: { 'X-Leaderboard-Key': key || '' } });
    if (!r.ok) throw new Error(r.status === 403 ? 'Wrong key.' : 'The server refused.');
  } else writeLocal([]);
  ping();
}
export function onChange(fn) { addEventListener('storage', e => { if (e.key === PING || e.key === KEY) fn(); }); }
