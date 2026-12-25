// Screens for the games that run in the viewer (floor.js, oncall.js, sabotage.js).
// A game says what to show as plain data. This file draws it on the page, and vr.js draws the same data on the wrist
// panel, so a game works in the headset without any extra code of its own.
//   bar:  { title, parts: [text…], tone, buttons: [{ label, fn, on }] }                 the strip at the top
//   card: { title, tone, text: [text…], big, note, list: [{ mark, head, sub }], keypad: { len, label, go },
//           field: { label, value, max, rows, onInput }, choices: [{ label, sub, fn, on, off }],
//           lines: [{ a, b }] (a table in small type), buttons: [{ label, fn, primary, keep }],
//           node: () => element (page only), wide }                                       a panel over the room
//   side: [{ head, sub, tone, fn }]                                                      a short list at the left
// keypad.go(digits) returns a message if the number is wrong. A button's fn is given what was typed in the field. Everything is written as text, never as HTML,
// because some of it is typed by players.

const CSS = `
#gbar{position:fixed;left:0;right:0;margin:0 auto;width:fit-content;top:max(58px,var(--hd,58px));background:#101820f2;border:1px solid var(--teal);border-radius:10px;padding:6px 8px 6px 14px;display:none;align-items:center;gap:6px 12px;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);z-index:3}
#gbar b{color:var(--acc2);font-weight:600} #gbar .m{color:var(--ink);font-size:13px;font-variant-numeric:tabular-nums} #gbar .m+.m::before{content:"·";color:var(--mute);margin-right:12px}
@media (max-width:759px){#gbar{left:12px;right:12px;width:auto;max-width:none;gap:5px 9px;padding:7px 10px} #gbar .m{font-size:12.5px} #gbar .m+.m::before{margin-right:9px}}
#gbar.warn{border-color:#ff7a6b} #gbar button{padding:5px 11px}
#gcard{position:fixed;inset:var(--hd,56px) 0 0 0;background:#0009;display:none;place-items:center;z-index:6;padding:12px;overflow:auto}
#gcard .gc{width:min(500px,100%);background:#141a22;border:1px solid var(--line);border-radius:14px;padding:20px 22px;max-height:100%;overflow:auto}
#gcard .gc.wide{width:min(760px,100%)}
#gcard h3{margin:0 0 8px;font:500 20px/1.25 "Space Grotesk","Inter",system-ui,sans-serif} #gcard.bad h3{color:#ff8a7c} #gcard.good h3{color:#6fdc9a}
#gcard p{margin:0 0 9px;color:#cdd3d9;line-height:1.5} #gcard .note{color:var(--mute);font-size:12.5px;margin-top:10px}
#gcard .big{font:600 clamp(44px,12vw,68px)/1.1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-align:center;padding:14px 0 14px .14em;margin:10px 0 6px;background:#0c1117;border:1px solid var(--line);border-radius:12px;color:#fff}
#gcard .big.long{font-size:clamp(24px,6.6vw,38px);letter-spacing:.04em;padding:14px 6px}
#gcard .ln{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0 22px;margin-top:10px} #gcard .ln div{display:flex;gap:10px;padding:5px 2px;border-bottom:1px solid #222b35;font-size:13.5px} #gcard .ln span:first-child{color:var(--mute);min-width:58px;white-space:nowrap}
#gcard .err{color:#ffb4a8;min-height:1.4em;margin:8px 0 0;text-align:center;font-size:13.5px}
#gcard .kl{color:var(--mute);font-size:13px;text-align:center;margin:10px 0 6px}
#gcard .kd{display:flex;gap:8px;justify-content:center} #gcard .kd span{width:46px;height:56px;border:1px solid #3a4552;border-radius:9px;background:#0c1117;display:grid;place-items:center;font:600 28px ui-monospace,Menlo,monospace;color:#fff} #gcard .kd span.at{border-color:var(--teal)}
#gcard .kp{display:grid;grid-template-columns:repeat(3,76px);gap:8px;justify-content:center;margin-top:12px} #gcard .kp button{height:50px;font-size:20px;font-weight:600}
#gcard .ch{display:grid;gap:8px;margin-top:12px} #gcard .ch.two{grid-template-columns:1fr 1fr} #gcard .ch button{text-align:left;padding:11px 14px;min-height:48px} #gcard .ch button b{display:block;font-weight:600;font-size:15px} #gcard .ch button small{display:block;color:var(--mute);font-size:12.5px;margin-top:2px} #gcard .ch button.on small{color:#d5e6e4} #gcard .ch button:disabled{opacity:.45;cursor:default}
#gcard .ls{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:8px} #gcard .ls li{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;padding:9px 12px;border:1px solid var(--line);border-radius:9px;background:#0f151c} #gcard .ls .mk{grid-row:span 2;font-weight:600;color:var(--acc2);min-width:24px} #gcard .ls .mk.ok{color:#6fdc9a} #gcard .ls .mk.no{color:#ff8a7c} #gcard .ls small{color:var(--mute);font-size:12.5px}
#gcard label.fl{display:block;color:var(--mute);font-size:13px;margin:12px 0 5px} #gcard textarea,#gcard input{width:100%;padding:10px 12px;border-radius:9px;border:1px solid var(--line);background:#0c1117;color:var(--ink);font:inherit;resize:vertical}
#gcard .row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}
#gcard button.on{background:var(--acc);border-color:var(--teal)}
#gside{position:fixed;left:12px;top:calc(max(58px,var(--hd,58px)) + 8px);width:238px;z-index:2;display:none;gap:6px} #gside button{display:block;width:100%;text-align:left;background:#101820f2;border:1px solid var(--line);border-left:4px solid var(--teal);border-radius:8px;padding:8px 12px} #gside button.warn{border-left-color:#ffb020} #gside button.bad{border-left-color:#ff7a6b;background:#2a1716f2}
#gside b{display:block;font-weight:600;font-size:14px} #gside small{display:block;color:#b9c0c4;font-size:12.5px;font-variant-numeric:tabular-nums;margin-top:1px}
@media (max-width:1000px){#gside{display:none!important}} body.leading #gside{max-height:none}
body.secret #bList,body.secret #bTasks,body.secret .x-id{display:none!important}
body.game #scenHud,body.game #bTasks,body.game #bCab{display:none!important}`;

export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function createGameUI({ changed = () => {} } = {}) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const bar = el('div'); bar.id = 'gbar'; bar.setAttribute('role', 'status'); const wrap = el('div'); wrap.id = 'gcard'; wrap.setAttribute('role', 'dialog'); document.body.append(bar, wrap);
  new ResizeObserver(() => { const s = document.documentElement.style; s.setProperty('--hud', bar.offsetHeight ? bar.offsetHeight + 6 + 'px' : '0px'); s.setProperty('--hudw', bar.offsetWidth + 'px'); }).observe(bar);
  const side = el('div'); side.id = 'gside'; document.body.append(side);
  let B = null, K = null, L = null, typed = '', err = '', busy = false, early = [];

  function setBar(b) {
    const same = B && b && B.title === b.title && B.tone === b.tone && JSON.stringify((B.buttons || []).map(x => [x.label, !!x.on])) === JSON.stringify((b.buttons || []).map(x => [x.label, !!x.on]));
    B = b; bar.style.display = b ? 'flex' : 'none'; if (!b) { bar.replaceChildren(); return; }
    bar.classList.toggle('warn', b.tone === 'warn');
    const parts = (b.parts || []).filter(Boolean);
    if (same) {                                                        // once a second: only the words change, so buttons stay clickable
      const ms = [...bar.querySelectorAll('.m')]; if (ms.length === parts.length) { ms.forEach((m, i) => { if (m.textContent !== parts[i]) m.textContent = parts[i]; }); return; }
    }
    bar.replaceChildren(el('b', '', b.title), ...parts.map(p => el('span', 'm', p)), ...(b.buttons || []).map(q => { const x = el('button', q.on ? 'on' : '', q.label); x.onclick = () => B?.buttons?.find(z => z.label === q.label)?.fn(); return x; }));
    changed();
  }
  function setSide(list) {
    const sig = (q) => q.head + '|' + (q.tone || ''), same = L && list && L.map(sig).join() === list.map(sig).join(); L = list;
    side.style.display = list?.length ? 'grid' : 'none'; if (!list) { side.replaceChildren(); return; }
    if (same) { [...side.children].forEach((b, i) => { const x = b.lastChild; if (x.textContent !== list[i].sub) x.textContent = list[i].sub; }); return; }
    side.replaceChildren(...list.map((q, i) => { const b = el('button', q.tone || ''); b.append(el('b', '', q.head), el('small', '', q.sub)); b.onclick = () => L?.[i]?.fn(); return b; })); changed();
  }
  function card(k) { K = k; typed = ''; err = ''; busy = false; early = []; draw(); changed(); }
  function press(b) { const k = K; if (!b.keep) { K = null; draw(); } b.fn?.(k?.field?.value); if (K === k) draw(); changed(); }
  function key(ch) {
    const P = K?.keypad; if (!P) return; if (busy) { early.push(ch); return; } err = '';
    typed = ch === 'back' ? typed.slice(0, -1) : (typed + ch).slice(0, P.len);
    if (typed.length === P.len) { busy = true; const k = K; setTimeout(() => { busy = false; if (K !== k) return; const q = early, m = P.go(typed); if (K === k) { err = m || ''; typed = ''; early = []; draw(); } else if (K?.keypad) q.forEach(key); changed(); }, 180); }          // a long code comes in parts: keep what was typed while this part was being checked
    drawKeys(); changed();
  }
  function drawKeys() {
    const kd = wrap.querySelector('.kd'); if (!kd) return;
    [...kd.children].forEach((s, i) => { s.textContent = typed[i] || ''; s.className = i === typed.length ? 'at' : ''; });
    wrap.querySelector('.err').textContent = err;
  }
  function draw() {
    wrap.style.display = K ? 'grid' : 'none'; wrap.className = K?.tone || ''; wrap.replaceChildren(); if (!K) return;
    const c = el('div', 'gc' + (K.wide ? ' wide' : '')); wrap.append(c); c.append(el('h3', '', K.title));
    for (const t of K.text || []) c.append(el('p', '', t));
    if (K.big) c.append(el('div', 'big' + (K.big.length > 6 ? ' long' : ''), K.big));
    if (K.keypad) {
      c.append(el('div', 'kl', K.keypad.label)); const kd = el('div', 'kd'); for (let i = 0; i < K.keypad.len; i++) kd.append(el('span')); c.append(kd, el('div', 'err'));
      const kp = el('div', 'kp'); for (const ch of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0']) { const b = el('button', '', ch === 'back' ? '⌫' : ch); if (ch === 'back') b.setAttribute('aria-label', 'Delete'); b.onclick = () => key(ch); kp.append(b); } c.append(kp); drawKeys();
    }
    if (K.node) c.append(K.node());
    if (K.choices) { const g = el('div', 'ch' + (K.choices.length > 3 && !K.choices.some(q => q.sub) ? ' two' : '')); for (const q of K.choices) { const b = el('button', q.on ? 'on' : ''); b.append(el('b', '', q.label)); if (q.sub) b.append(el('small', '', q.sub)); b.disabled = !!q.off; b.onclick = () => press({ ...q, keep: q.keep }); g.append(b); } c.append(g); }
    if (K.list) { const u = el('ul', 'ls'); for (const q of K.list) { const li = el('li'); li.append(el('span', 'mk ' + (q.tone || ''), q.mark), el('span', '', q.head), el('small', '', q.sub || '')); u.append(li); } c.append(u); }
    if (K.lines) { const u = el('div', 'ln'); for (const q of K.lines) { const r = el('div'); r.append(el('span', '', q.a), el('span', '', q.b)); u.append(r); } c.append(u); }
    if (K.field) {
      const f = K.field, lb = el('label', 'fl', f.label), t = el(f.rows ? 'textarea' : 'input'); if (f.rows) t.rows = f.rows; t.maxLength = f.max || 400; t.value = f.value || ''; t.placeholder = f.hint || '';
      t.oninput = () => { f.value = t.value; f.onInput?.(t.value); }; t.onkeydown = e => e.stopPropagation(); lb.append(t); c.append(lb);
    }
    if (K.note) c.append(el('div', 'note', K.note));
    if (K.vrNote && headset) c.append(el('div', 'note', 'In a headset? Press Enter VR at the top first. These screens then move to a panel on your left wrist.'));
    if (K.buttons?.length) { const r = el('div', 'row'); for (const q of K.buttons) { const b = el('button', q.primary ? 'on' : '', q.label); b.onclick = () => press(q); r.append(b); } c.append(r); }
  }
  addEventListener('keydown', e => {
    if (!K?.keypad || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) { key(e.key); e.preventDefault(); } else if (e.key === 'Backspace') { key('back'); e.preventDefault(); }
  });
  // in a headset's browser: say where the screens go once VR starts
  let headset = false; navigator.xr?.isSessionSupported?.('immersive-vr').then(ok => { headset = !!ok; if (ok && K?.vrNote) draw(); }).catch(() => {});
  return { bar: setBar, side: setSide, card, open: () => !!K, key, press, view: () => ({ bar: B, card: K, side: L, typed, err }) };
}
