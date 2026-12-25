// Shared by the pages in games/: small DOM helpers, the theme button, the list of rooms and the QR code.
export const $ = (id) => document.getElementById(id);
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null) continue; if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v); }
  for (const q of kids.flat()) if (q != null && q !== '') e.append(q);
  return e;
}
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
// same saved choice as the rest of the site
export function theme() {
  const img = $('logo-img'), b = $('theme-btn'); if (img) img.onerror = () => { const s = document.createElement('span'); s.className = 'logo-mark'; s.textContent = 'ATU'; img.replaceWith(s); };
  const read = () => { try { return localStorage.getItem('archive-theme'); } catch (e) { return null; } };
  const set = (t) => { document.documentElement.setAttribute('data-theme', t); b.innerHTML = t === 'dark' ? SUN : MOON; try { localStorage.setItem('archive-theme', t); } catch (e) {} };
  set(read() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  b.onclick = () => set(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
}

export const CAMPUSES = [{ id: 'sligo', name: 'Sligo' }, { id: 'letterkenny', name: 'Letterkenny' }, { id: 'galway', name: 'Galway' }];
// every room with a working viewer, from the campuses' projects.json
export async function rooms() {
  const all = await Promise.all(CAMPUSES.map(c => fetch(`../${c.id}/projects.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : []).catch(() => [])
    .then(list => (Array.isArray(list) ? list : []).filter(p => p.viewer).map(p => ({ title: p.title, campus: c, studio: p.studio, path: `${c.id}/${p.viewer}` })))));
  return all.flat();
}
export async function loadRoom(room) {
  const dir = `../models/${room.path}/`, r = await (await fetch(dir + 'room.json')).json(), m = await (await fetch(dir + r.model.devices)).json();
  return { room: r, racks: m.racks, devices: m.devices };
}

// an address another device can open. A copy running inside claude.ai can't be opened from outside, so it gives the live site's
const SITE = 'https://raymondmcnally.github.io/ATU_Server_Room_Training/';
export const publicURL = (path) => new URL(path, /claude|anthropic/i.test(location.hostname) ? SITE : new URL('../', location.href)).href;

let lib = null;
const loadQR = () => lib || (lib = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'; s.onload = () => ok(window.qrcode); s.onerror = no; document.head.append(s); }));
export async function qrInto(box, text, scale = 4) {
  box.hidden = false; box.textContent = 'Making the QR code…';
  try {
    const QR = await loadQR(), q = QR(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = 3, c = document.createElement('canvas'); c.width = c.height = (n + m * 2) * scale;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect((k + m) * scale, (r + m) * scale, scale, scale);
    const i = new Image(); i.alt = 'QR code for this address'; i.src = c.toDataURL('image/png'); box.replaceChildren(i);
  } catch (e) { box.hidden = true; }
}
