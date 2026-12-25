// Fault-finding scenarios: a ticket names a host or symptom (never a rack position), the student has to find
// the device from its labels and fault indicators, then carry out the physical fix in the right order.
// Each run picks a random target. Critical errors (data loss, outage, handling powered parts) fail the run;
// smaller slips are recorded as mistakes and shown in the debrief.

import * as LB from './leaderboard.js';

const CSS = `
#scenModal .lb{margin:12px 0 4px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:#0c1117}
#scenModal .lb b{color:var(--acc2)} #scenModal .lb .f{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
#scenModal .lb input{flex:1;min-width:140px;padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:#141a22;color:var(--ink);font:inherit}
#scenModal .lb small{color:var(--mute);display:block;margin-top:6px;font-size:11.5px}
#scenModal .lb ol{margin:8px 0 0;padding-left:22px} #scenModal .lb li{margin:2px 0} #scenModal .lb li.me{color:var(--teal,#66ABA4);font-weight:600}
#scenModal .lb .sc{color:var(--mute);font-variant-numeric:tabular-nums}
#scenBtnPanel{position:fixed;top:calc(max(56px,var(--hd,56px)) + max(0px,min(var(--hud,0px),(var(--hudw,0px)/2 + 380px - 50vw)*999)));right:12px;width:min(360px,calc(100vw - 24px));max-height:calc(100vh - 80px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;display:none;backdrop-filter:blur(6px)}
#scenBtnPanel .hd{padding:12px 14px 6px;color:var(--acc2);font-weight:600;font-size:12px}
#scenBtnPanel .sc{padding:10px 14px;border-top:1px solid var(--line)}
#scenBtnPanel .st{font-weight:600} #scenBtnPanel .lv{color:var(--mute);font-size:12px;margin:2px 0 4px} #scenBtnPanel .sd{color:var(--mute);font-size:12.5px;margin-bottom:8px}
#scenHud{position:fixed;left:50%;transform:translateX(-50%);top:max(58px,var(--hd,58px));background:#101820f2;border:1px solid var(--acc);border-radius:10px;padding:6px 8px 6px 12px;display:none;align-items:center;gap:10px;flex-wrap:wrap;max-width:calc(100vw - 24px);z-index:3}
@media (min-width:760px){#scenHud{flex-wrap:nowrap;white-space:nowrap}}
@media (max-width:759px){#scenHud{left:12px;right:12px;transform:none;max-width:none;gap:6px 10px}#scenHud button{padding:5px 9px;font-size:13px}}
#scenHud b{color:var(--acc2)} #scenHud .m{color:var(--mute);font-size:12.5px}
#scenModal{position:fixed;inset:0;background:#0009;display:none;place-items:center;z-index:5}
#scenModal .card{width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 40px);overflow:auto;background:#141a22;border:1px solid var(--line);border-radius:14px;padding:18px 20px}
#scenModal h3{margin:0 0 4px;font-size:18px} #scenModal .meta{color:var(--mute);font-size:12.5px;margin-bottom:12px}
#scenModal .ticket{background:#0c1117;border:1px solid var(--line);border-radius:10px;padding:12px 14px;font:13px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}
#scenModal .res{font-size:22px;font-weight:700;margin:4px 0} #scenModal .pass{color:#5fd38a} #scenModal .fail{color:#ff7a6b}
#scenModal ul{padding-left:20px;margin:6px 0} #scenModal li{margin:3px 0}
#scenModal .row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}
#scenModal .kv{display:grid;grid-template-columns:auto 1fr;gap:3px 14px;margin:10px 0}
#scenModal .kv span:nth-child(odd){color:var(--mute)} #scenModal a.wt{color:var(--teal,#66ABA4);text-underline-offset:3px}
`;

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const loc = (d) => `rack ${d.rack}, U${d.u_bottom}${d.height_u > 1 ? '–U' + d.u_top : ''}`;
const stamp = () => { const d = new Date(); return d.toLocaleDateString('en-IE') + ' ' + d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' }); };

// ---------------------------------------------------------------- scenario definitions
// setup(r, ctx) → { targets:[device], faults:[[device, faults]], ticket, stages:[[{dev,ev,arg}]], hints:[3], debrief:[...], judge?(o,e,arg) }
const SCENARIOS = [
  {
    id: 'raid', equipment: 'Servers', skill: 'Hot-swap a failed disk without data loss', title: 'Degraded RAID array', level: 'Beginner', mins: 5,
    blurb: 'A disk has failed in a server. Find the server and hot-swap the failed disk without losing data.',
    setup(r, c) {
      const t = pick(r, c.servers()); const d = t.userData.info;
      const bay = Math.floor(r() * (d.height_u >= 2 ? 12 : 4));
      return {
        targets: [t], faults: [[t, { drive: bay }]],
        ticket: `From: OpenManage monitoring\nSeverity: WARNING\nHost: ${d.hostname}  (service tag ${d.serviceTag})\n\nVirtual Disk 0 (RAID 5) is DEGRADED.\nPhysical Disk 0:1:${bay} has failed.\n\nA replacement disk is on the bench. Replace the failed disk.\nThe server must stay online.`,
        stages: [[{ dev: t, ev: 'drive_out_faulty' }], [{ dev: t, ev: 'drive_replaced' }], [{ dev: t, ev: 'bezel_on' }, { dev: t, ev: 'return_rack' }]],
        hints: ['Servers carry a hostname label on the bezel. The Devices list works like the asset register (CMDB): search for the hostname to find its location.',
          `${d.hostname} is in ${loc(d)}. Its system LED on the left of the front panel is amber.`,
          `Put it on the bench, remove the bezel, and look for the drive with the amber status LED – that is bay ${bay}. Tap it to eject it, tap again to insert the new disk.`],
        debrief: ['RAID 5 survives one failed disk. While degraded, removing any healthy disk destroys the array – always confirm the amber LED (and the bay number in the alert) before pulling.',
          'Disks are hot-swap (orange release button): no shutdown is needed, and shutting down would cause avoidable downtime.',
          'After the swap the array rebuilds automatically; refit the bezel and return the server to the rack.'],
        judge: (o, e) => (o === t && e === 'power_off') ? 'Shut down a server unnecessarily – disks are hot-swappable' : null,
      };
    },
  },
  {
    id: 'psu', equipment: 'Servers', skill: 'Read PSU LEDs in the hot aisle and hot-swap the failed supply', title: 'Power supply failure', level: 'Beginner', mins: 5,
    blurb: 'A server has lost power redundancy. Find the failed power supply from the hot aisle and hot-swap it.',
    setup(r, c) {
      const t = pick(r, c.servers()); const d = t.userData.info; const i = Math.floor(r() * 2);
      return {
        targets: [t], faults: [[t, { psu: i }]],
        ticket: `From: iDRAC alert\nSeverity: CRITICAL\nHost: ${d.hostname}\n\nPower Supply ${i + 1} failed. Power supply redundancy is lost.\nThe system is running on the remaining supply.\n\nReplace the failed supply (spare on the bench). Do not interrupt service.`,
        stages: [[{ dev: t, ev: 'psu_out_faulty' }], [{ dev: t, ev: 'psu_replaced' }], [{ dev: t, ev: 'return_rack' }]],
        hints: ['Power supplies are at the back of the servers. Use the Hot aisle view and look for an amber PSU LED.',
          `${d.hostname} is in ${loc(d)}; PSU ${i + 1} is on the ${i ? 'right' : 'left'} when you face the rear.`,
          'Put it on the bench and use Turn around. Tap the PSU with the amber LED to pull it, then tap again to insert the replacement.'],
        debrief: ['Redundant (1+1) supplies let you hot-swap one while the other carries the load – but pulling the working supply drops the server.',
          'Confirm the failed unit by its amber LED from the hot aisle before touching anything; the alert number and the physical position should agree.',
          'No shutdown is needed for a hot-swap PSU.'],
        judge: (o, e) => (o === t && e === 'power_off') ? 'Shut down a server unnecessarily – the PSU is hot-swappable' : null,
      };
    },
  },
  {
    id: 'fan', equipment: 'Servers', skill: 'Diagnose overheating and replace a fan in the right order', title: 'Overheating server', level: 'Intermediate', mins: 8,
    blurb: 'A server reports a thermal warning. Open it up, find the failed fan and replace it.',
    setup(r, c) {
      const t = pick(r, c.servers()); const d = t.userData.info; const nf = d.height_u >= 2 ? 6 : 8; const i = Math.floor(r() * nf);
      return {
        targets: [t], faults: [[t, { fan: i }]],
        ticket: `From: Environmental monitoring\nSeverity: WARNING\nHost: ${d.hostname}\n\nSystem Board Fan${i + 1} RPM is 0 (lower critical threshold).\nInlet temperature rising.\n\nReplace the failed fan. Fans are hot-swappable.`,
        stages: [[{ dev: t, ev: 'fan_out_faulty' }], [{ dev: t, ev: 'fan_replaced' }], [{ dev: t, ev: 'lid_closed' }, { dev: t, ev: 'return_rack' }]],
        hints: [`Find ${d.hostname} by its label or in the Devices list. The temperature icon on its front panel is amber.`,
          `${d.hostname} is in ${loc(d)}. Put it on the bench and remove the top cover.`,
          `Fan ${i + 1} is the one that is not spinning, with an amber LED. Lift it out, then tap again to fit the new fan, and refit the cover.`],
        debrief: ['Fans are hot-swap, so the server can stay powered – but do not leave the cover off for long: it forms part of the airflow path.',
          'Only the failed fan should be removed; pulling healthy fans raises the temperature further.',
          'Close the cover and return the server so airflow through the rack is restored.'],
      };
    },
  },
  {
    id: 'dimm', equipment: 'Servers', skill: 'Safe shutdown, anti-static order of work, memory replacement', title: 'Memory errors', level: 'Intermediate', mins: 10,
    blurb: 'A server is logging memory errors. Plan a shutdown, open it and reseat the named memory module.',
    setup(r, c) {
      const t = pick(r, c.servers()); const d = t.userData.info;
      const name = `DIMM ${pick(r, ['A', 'B'])}${1 + Math.floor(r() * 12)}`;
      return {
        targets: [t], faults: [[t, { dimm: name }]],
        ticket: `From: System Event Log (approved change CHG-${1000 + Math.floor(r() * 9000)})\nSeverity: WARNING\nHost: ${d.hostname}\n\nCorrectable memory error rate exceeded for ${name}.\n\nMaintenance window approved: shut the server down,\nreseat ${name}, reassemble and power it back on.`,
        stages: [[{ dev: t, ev: 'power_off' }], [{ dev: t, ev: 'shroud_off' }], [{ dev: t, ev: 'dimm', arg: name }],
          [{ dev: t, ev: 'shroud_on' }], [{ dev: t, ev: 'lid_closed' }, { dev: t, ev: 'return_rack' }], [{ dev: t, ev: 'power_on' }]],
        hints: [`Memory is not hot-swappable. Find ${d.hostname} and power it off with its power button before opening it.`,
          `${d.hostname} is in ${loc(d)}. On the bench: top cover, then the black air shroud.`,
          `The service label on the lid shows the slot layout. ${name}: CPU ${name[5] === 'A' ? '1 (left)' : '2 (right)'}, slot ${name.slice(6)}. Tap it to reseat, then refit the shroud and cover, return it and power on.`],
        debrief: ['Memory, CPUs and expansion cards must only be handled with the server shut down – and the change must be approved first.',
          'Reseat exactly the module named in the log; slot names are printed on the board and on the service label.',
          'The air shroud must go back before the cover: without it the CPUs and memory overheat.'],
        judge: (o, e, a) => (o === t && e === 'dimm' && a !== name) ? `Reseated ${a} instead of ${name}` : null,
      };
    },
  },
  {
    id: 'ups', equipment: 'Power', skill: 'UPS alarms and battery replacement', title: 'UPS battery alarm', level: 'Beginner', mins: 5,
    blurb: 'One of the UPS units is alarming. Find it and replace the failed battery cartridge.',
    setup(r, c) {
      const t = pick(r, c.ups()); const d = t.userData.info;
      return {
        targets: [t], faults: [[t, { battery: true }]],
        ticket: `From: Room monitoring\nSeverity: WARNING\nLocation: Server room\n\nA UPS is reporting "Replace battery". Battery self-test failed.\n\nFind the UPS and replace the failed battery cartridge\n(spare on the bench). Keep the load running.`,
        stages: [[{ dev: t, ev: 'battery_out_faulty' }], [{ dev: t, ev: 'battery_replaced' }], [{ dev: t, ev: 'bezel_on' }, { dev: t, ev: 'return_rack' }]],
        hints: ['The UPS units are at the bottom of the racks. Look for an amber LED and the display.',
          `It is ${d.hostname} in ${loc(d)}.`,
          'Put it on the bench, remove the front bezel and pull out the cartridge marked as failed, then tap it again to fit the new one.'],
        debrief: ['UPS batteries are hot-swappable: the connected load keeps running on mains while you swap.',
          'Check the display and LED to identify the unit – the alarm only said "a UPS".',
          'After fitting, the UPS runs a self-test; refit the bezel.'],
      };
    },
  },
  {
    id: 'patch', equipment: 'Network', skill: 'Patch a new connection from the patch panel to the switch', title: 'New network connection', level: 'Beginner', mins: 5,
    blurb: 'Patch a new desk outlet through to the switch named in a service request.',
    setup(r, c) {
      const pp = pick(r, c.patch()), sw = pick(r, c.switches());
      const p = 1 + Math.floor(r() * 24), q = 1 + Math.floor(r() * (sw.userData.info.type.includes('48') ? 48 : 24));
      return {
        targets: [pp, sw], faults: [[pp, { free: [p] }], [sw, { free: [q] }]],
        ticket: `From: Service desk\nType: Service request SR-${2000 + Math.floor(r() * 7000)}\n\nNew staff member at desk G-1${String(p).padStart(2, '0')}.\nWall outlet G-1${String(p).padStart(2, '0')} terminates on ${pp.userData.info.hostname} port ${p}.\n\nPatch it to ${sw.userData.info.hostname} port ${q} (user VLAN).`,
        stages: [[{ dev: pp, ev: 'plug', arg: p }, { dev: sw, ev: 'plug', arg: q }], [{ dev: sw, ev: 'link', arg: [`${pp.name}:${p}`, `${sw.name}:${q}`].sort().join('=') }]],
        hints: ['Patch panels and switches have hostname labels on their left ear. The Devices list can find them too.',
          `${pp.userData.info.hostname} is in ${loc(pp.userData.info)}; ${sw.userData.info.hostname} is in ${loc(sw.userData.info)}.`,
          `Select the patch panel and tap port ${p}: a lead is plugged in and its other end is in your hand. Then find the switch and tap port ${q}. Ports are numbered left to right; on switches odd ports are on the top row.`],
        debrief: ['Patching is done in the rack, live – but only ever touch the ports on the work order.',
          'Unplugging someone else\'s lead cuts off a working user or server.',
          'Check the switch link light comes on after patching, and trace the lead to confirm both ends.',
          'Pick the lead length from the route it really takes (up the side of the rack and along the top), not the straight line.'],
        judge: (o, e, a) => {
          if (e === 'unplug') return `Unplugged a live connection (${o.userData.info.hostname} port ${a})`;
          if (e === 'plug' && !((o === pp && a === p) || (o === sw && a === q))) return `Patched the wrong port (${o.userData.info.hostname || o.name} port ${a})`;
          return null;
        },
      };
    },
  },
  {
    id: 'link', equipment: 'Network', skill: 'Trace a lost link and reseat the connection', title: 'Server lost its network', level: 'Intermediate', mins: 6,
    blurb: 'A switch port has gone down. Find the physical cause and fix it without disturbing other connections.',
    setup(r, c) {
      const sw = pick(r, c.switches()); const n = sw.userData.info.type.includes('48') ? 48 : 24; const p = 1 + Math.floor(r() * n);
      return {
        targets: [sw], faults: [[sw, { loose: [p] }]],
        ticket: `From: Network monitoring\nSeverity: MAJOR\n\n%LINK-3-UPDOWN: Interface GigabitEthernet1/0/${p}\non ${sw.userData.info.hostname} changed state to down.\n\nUsers report the service on that port is unreachable.\nCheck the physical connection.`,
        stages: [[{ dev: sw, ev: 'reseat', arg: p }]],
        hints: [`Find ${sw.userData.info.hostname} by the label on its left ear or in the Devices list.`,
          `It is in ${loc(sw.userData.info)}. Port ${p} has a cable in it, but its link light is off.`,
          `Look closely: the cable in port ${p} is sticking out slightly. Tap it to push it home.`],
        debrief: ['A port that is down with a cable fitted is very often a lead that is not fully latched.',
          'Check the link LED before and after: no light means no physical link.',
          'Tracing the lead shows what is on the other end, so you know who is affected.',
          'Do not unplug and re-patch other ports while investigating.'],
        judge: (o, e, a) => (e === 'unplug') ? `Unplugged a live connection (${o.userData.info.hostname || o.name} port ${a})` : (e === 'plug' ? `Patched an extra port (${o.userData.info.hostname || o.name} port ${a})` : null),
      };
    },
  },
];

// ---------------------------------------------------------------- engine + UI
// public catalogue of the scenarios, for the Scenarios section and the room pages
export const SCENARIO_INFO = SCENARIOS.map(({ id, title, level, mins, blurb, equipment, skill }) => ({ id, title, level, mins, blurb, equipment, skill }));

export function initScenarios(ctx) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const panel = document.createElement('div'); panel.id = 'scenBtnPanel'; document.body.append(panel);
  const hud = document.createElement('div'); hud.id = 'scenHud'; document.body.append(hud);
  new ResizeObserver(() => { const s = document.documentElement.style; s.setProperty('--hud', hud.offsetHeight ? hud.offsetHeight + 6 + 'px' : '0px'); s.setProperty('--hudw', hud.offsetWidth + 'px'); }).observe(hud);
  const modal = document.createElement('div'); modal.id = 'scenModal'; document.body.append(modal);
  let run = null, timer = 0, lastId = null;
  const lists = {
    servers: () => ctx.modelled.filter(o => o.userData.model.kind === 'server'),
    ups: () => ctx.modelled.filter(o => o.userData.model.kind === 'ups'),
    switches: () => ctx.modelled.filter(o => o.userData.model.kind === 'switch'),
    patch: () => ctx.modelled.filter(o => o.userData.model.kind === 'patch'),
  };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function clearFaults() {
    ctx.prepareLeads?.([]);
    for (const o of ctx.modelled) {
      const d = o.userData.info;
      if (d.faults || d.power === false || d.freePorts?.length) { d.faults = null; d.power = true; d.freePorts = []; ctx.rebuild(o); }
    }
  }
  function renderPanel() {
    let h = '<div class="hd">Fault-finding scenarios</div>';
    if (run && run.status === 'active') h += `<div class="sc"><div class="st">In progress: ${esc(run.sc.title)}</div><div class="sd">Stage ${run.stage + 1} of ${run.stages.length} · ${fmt(performance.now() - run.t0)}</div><button data-a="ticket">Show ticket</button> <button data-a="stop">Abandon</button></div>`;
    h += SCENARIOS.map(s => `<div class="sc"><div class="st">${esc(s.title)}</div><div class="lv">${s.level} · about ${s.mins} min</div><div class="sd">${esc(s.blurb)}</div><button data-s="${s.id}">Start</button></div>`).join('');
    h += '<div class="sc"><div class="sd">Each run picks a different device. Read the ticket, find the device from its labels and lights, and fix it. Critical errors end the run.</div><button data-a="clear">Clear all faults (free practice)</button></div>';
    panel.innerHTML = h;
    panel.querySelectorAll('button[data-s]').forEach(b => b.onclick = () => start(b.dataset.s));
    panel.querySelectorAll('button[data-a]').forEach(b => b.onclick = () => {
      if (b.dataset.a === 'ticket') showTicket(); if (b.dataset.a === 'stop') abandon(); if (b.dataset.a === 'clear') { abandon(); clearFaults(); ctx.toast('All faults cleared – free practice'); }
      renderPanel();
    });
  }
  function renderHud() {
    if (!run) { hud.style.display = 'none'; return; }
    hud.style.display = 'flex';
    hud.innerHTML = `<b>${esc(run.sc.title)}</b><span class="m">${fmt((run.tEnd || performance.now()) - run.t0)} · stage ${Math.min(run.stage + 1, run.stages.length)}/${run.stages.length} · hints ${run.hints} · mistakes ${run.mistakes.length}</span>`
      + `<button data-a="t">Ticket</button>` + (run.status === 'active' ? `<button data-a="h">Hint</button><button data-a="x">Abandon</button>` : `<button data-a="d">Debrief</button><button data-a="x">Close</button>`);
    hud.querySelector('[data-a=t]').onclick = showTicket;
    hud.querySelector('[data-a=h]')?.addEventListener('click', hint);
    hud.querySelector('[data-a=d]')?.addEventListener('click', showDebrief);
    hud.querySelector('[data-a=x]').onclick = () => { if (run?.status === 'active') abandon(); else { run = null; renderHud(); } };
  }
  function modalCard(html, buttons) {
    ctx.hideToast?.();
    modal.innerHTML = `<div class="card">${html}<div class="row">${buttons.map((b, i) => `<button data-i="${i}" ${b.primary ? 'class="on"' : ''}>${esc(b.label)}</button>`).join('')}</div></div>`;
    modal.querySelectorAll('button[data-i]').forEach(btn => btn.onclick = () => { modal.style.display = 'none'; buttons[+btn.dataset.i].fn?.(); });
    modal.style.display = 'grid';
  }
  function showTicket() {
    if (!run) return;
    modalCard(`<h3>${esc(run.sc.title)}</h3><div class="meta">${run.sc.level} · ticket received ${esc(run.when)}</div><div class="ticket">${esc(run.ticket)}</div>`, [{ label: run.status === 'active' ? 'Start working' : 'Close', primary: true }]);
  }
  function hint() {
    if (!run || run.status !== 'active') return;
    const i = Math.min(run.hints, run.hintText.length - 1); if (run.hints < run.hintText.length) run.hints++;
    modalCard(`<h3>Hint ${i + 1} of ${run.hintText.length}</h3><p>${esc(run.hintText[i])}</p>`, [{ label: 'OK', primary: true }]);
    renderHud();
  }
  function start(id, seed) {
    abandon(true); clearFaults(); ctx.fromBench();
    const sc = SCENARIOS.find(s => s.id === id); if (!sc) return; lastId = id;
    const r = rng(seed ?? (Date.now() & 0xffffffff));
    const cfg = sc.setup(r, lists);
    ctx.prepareLeads?.(cfg.faults);
    for (const [o, f] of cfg.faults) {
      const d = o.userData.info;
      if (f.free) d.freePorts = f.free; else d.faults = f;
      d.power = true; ctx.rebuild(o);
    }
    run = { sc, ...cfg, hintText: cfg.hints, hints: 0, mistakes: [], seen: new Set(), stage: 0, done: new Set(), status: 'active', t0: performance.now(), when: stamp() };
    panel.style.display = 'none'; ctx.select(null); ctx.view('over');
    clearInterval(timer); timer = setInterval(renderHud, 1000);
    renderHud(); showTicket(); ctx.listChanged();
  }
  function abandon(silent) {
    if (run && run.status === 'active' && !silent) ctx.toast('Scenario abandoned');
    run = null; clearInterval(timer); renderHud();
  }
  function finish(pass, reason) {
    run.status = pass ? 'passed' : 'failed'; run.reason = reason; run.tEnd = performance.now();
    clearInterval(timer); renderHud(); setTimeout(showDebrief, pass ? 1500 : 800);                 // time to see the lights change first
  }
  function showDebrief() {
    if (!run || run.status === 'active') return;
    const pass = run.status === 'passed';
    const t = run.targets.map(o => `${o.userData.info.hostname || o.name} (${loc(o.userData.info)})`).join(', ');
    modalCard(`<h3>${esc(run.sc.title)} – debrief</h3>
      <div class="res ${pass ? 'pass' : 'fail'}">${pass ? (run.mistakes.length ? 'Completed with mistakes' : 'Completed') : 'Failed'}</div>
      ${pass ? '' : `<p>${esc(run.reason)}</p>`}
      <div class="kv"><span>Device</span><span>${esc(t)}</span><span>Time</span><span>${fmt(run.tEnd - run.t0)}</span><span>Hints used</span><span>${run.hints} of ${run.hintText.length}</span><span>Mistakes</span><span>${run.mistakes.length}</span></div>
      ${run.mistakes.length ? `<b>Mistakes</b><ul>${run.mistakes.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      ${pass ? lbBox(run) : ''}
      <b>Learning points</b><ul>${run.debrief.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
      ${pass && !run.mistakes.length ? '' : `<p><a class="wt" href="../walkthroughs/index.html#${esc(run.sc.id)}" target="_blank" rel="noopener">Watch how it’s done</a> (a video, opens in a new tab)</p>`}`,
      [{ label: 'Try again (new device)', fn: () => start(run.sc.id) }, { label: 'Close', primary: true }]);
    if (pass) wireLb(run);
  }
  // leaderboard: a completed run can be added under a nickname; score = time + penalties for hints and mistakes
  function lbBox(r) {
    const e = { ms: r.tEnd - r.t0, hints: r.hints, mistakes: r.mistakes.length };
    const pen = e.hints * LB.PENALTY.hint + e.mistakes * LB.PENALTY.mistake;
    return `<div class="lb" id="lbBox"><b>Leaderboard</b> · score ${LB.fmt(LB.scoreOf(e))}${pen ? ` <span class="sc">(${LB.fmt(e.ms)} + ${LB.fmt(pen)} for hints and mistakes)</span>` : ''}
      ${r.lbAdded ? '' : `<div class="f"><input id="lbName" maxlength="24" placeholder="Nickname or initials" value="${esc(LB.lastName())}" aria-label="Name for the leaderboard"><button id="lbAdd" class="on">Add to leaderboard</button></div>
      <small>Shown to everyone who uses this ${'board'}: use a nickname or initials, not your full name. 30 s is added per hint and 60 s per mistake.</small>`}
      <div id="lbRes"></div></div>`;
  }
  async function showLbResult(res, myId) {
    const box = modal.querySelector('#lbRes'); if (!box) return;
    box.innerHTML = `<p style="margin:8px 0 0">${res.rank ? `You're <b>${ordinal(res.rank)}</b> of ${res.of} on this scenario.` : ''}</p>
      <ol>${res.top.map(x => `<li class="${x.id === myId ? 'me' : ''}">${esc(x.name)} <span class="sc">${LB.fmt(x.score)}${x.hints || x.mistakes ? ' · ' + [x.hints ? x.hints + (x.hints === 1 ? ' hint' : ' hints') : '', x.mistakes ? x.mistakes + (x.mistakes === 1 ? ' mistake' : ' mistakes') : ''].filter(Boolean).join(', ') : ''}</span></li>`).join('')}</ol>`;
  }
  function wireLb(r) {
    const btn = modal.querySelector('#lbAdd'), inp = modal.querySelector('#lbName');
    if (r.lbAdded) { showLbResult(r.lbAdded, r.lbAdded.entry.id); return; }
    if (!btn) return;
    const go = async () => {
      const name = LB.cleanName(inp.value); if (!name) { inp.focus(); return; }
      btn.disabled = true; btn.textContent = 'Adding…';
      try {
        const res = await LB.add({ scenario: r.sc.id, title: r.sc.title, room: ctx.room?.path || '', roomName: ctx.room?.name || '', name, ms: Math.round(r.tEnd - r.t0), hints: r.hints, mistakes: r.mistakes.length });
        r.lbAdded = res; modal.querySelector('.lb .f')?.remove(); modal.querySelector('.lb small')?.remove(); showLbResult(res, res.entry.id);
      } catch (e) { btn.disabled = false; btn.textContent = 'Add to leaderboard'; ctx.toast(e.message === 'name' ? 'Type a nickname first' : e.message); }
    };
    btn.onclick = go; inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(); };
  }
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  function onEvent(o, e, arg) {
    if (!run || run.status !== 'active') return;
    if (e === 'critical') { finish(false, arg); return; }
    if (e === 'power_off' && !run.targets.includes(o)) { finish(false, `Powered off ${o.userData.info.hostname || 'a device'} – the wrong server. That is an unplanned outage.`); return; }
    const addMistake = (m) => { if (m && !run.seen.has(m)) { run.seen.add(m); run.mistakes.push(m); ctx.toast('Mistake: ' + m); renderHud(); } };
    if (e === 'mistake') { addMistake(arg); return; }
    const invasive = ['drive_out', 'drive_out_faulty', 'psu_out', 'psu_out_faulty', 'lid_open', 'bezel_off', 'battery_out', 'fan_out', 'shroud_off'];
    if (!run.targets.includes(o) && invasive.includes(e)) addMistake(`Worked on the wrong device (${o.userData.info.hostname || o.name})`);
    addMistake(run.judge?.(o, e, arg));
    const stage = run.stages[run.stage];
    stage.forEach((q, i) => { if (q.dev === o && q.ev === e && (q.arg == null || q.arg === arg)) run.done.add(run.stage + ':' + i); });
    while (run.stage < run.stages.length && run.stages[run.stage].every((_, i) => run.done.has(run.stage + ':' + i))) run.stage++;
    if (run.stage >= run.stages.length) finish(true);
    renderHud();
  }
  renderPanel(); renderHud();
  return {
    onEvent, start, abandon,
    toggle() { renderPanel(); panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; },
    hidePanel() { panel.style.display = 'none'; },
    active: () => !!(run && run.status === 'active'),
    // for the VR wrist panel
    vrInfo: () => ({
      lastId, list: SCENARIOS.map(s => ({ id: s.id, title: s.title, level: s.level })),
      run: run && { title: run.sc.title, status: run.status, stage: run.stage, stages: run.stages.length, ms: (run.tEnd || performance.now()) - run.t0,
        hints: run.hints, lastHint: run.hints ? run.hintText[run.hints - 1] : null, mistakes: run.mistakes.slice(), ticket: run.ticket, reason: run.reason, debrief: run.debrief },
    }),
    nextHint() { if (!run || run.status !== 'active') return null; if (run.hints < run.hintText.length) run.hints++; renderHud(); return run.hintText[run.hints - 1]; },
    close() { if (run && run.status !== 'active') { run = null; renderHud(); } },
    state: () => run && { id: run.sc.id, status: run.status, stage: run.stage, stages: run.stages.length, mistakes: run.mistakes.slice(), reason: run.reason, targets: run.targets.map(o => o.name), hints: run.hintText },
  };
}
