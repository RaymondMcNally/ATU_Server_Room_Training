// On Call (?game=oncall): one player, one shift, tickets that overlap. A ticket has a number of users cut off now, and
// often a larger number who will be if it is left. The score is uptime: the share of user time that was not lost.
// The jobs come from duo.js, the marking from jobs.js, the screens (page and wrist panel) from gameui.js.
import { makeJobs, applyOps, isCode, place } from './duo.js';
import { createRunner } from './jobs.js';
import { clock } from './gameui.js';
import * as LB from './leaderboard.js';

// tickets come in waves, so there is always a choice to make. waves: [minutes into the shift, how many tickets]
export const SHIFTS = {
  1: { id: 1, name: 'Quiet night', minutes: 5, blurb: '5 minutes, 4 tickets.', waves: [[0, 1], [1, 2], [2.9, 1]], pace: 1.1 },
  2: { id: 2, name: 'Normal shift', minutes: 10, blurb: '10 minutes, 7 tickets.', waves: [[0, 2], [2.5, 3], [5.8, 2]], pace: 1 },
  3: { id: 3, name: 'Bad day', minutes: 10, blurb: '10 minutes, 10 tickets, and they get worse sooner.', waves: [[0, 3], [2.7, 3], [5.4, 4]], pace: 0.85 },
};
const levelOf = (code) => SHIFTS[code[0] <= '3' ? 1 : code[0] <= '6' ? 2 : 3];
const CAMPUS = 1000;                                   // users on the campus: uptime is measured against all of them
const HINT = 0.2, SLIP = 0.1, RESTORE = 120;           // points of uptime lost for a hint or a mistake; seconds to restore lost data
// what runs on the servers, how many people notice when it stops, and whether its name is a plural
const SERVICE = { web: ['The website', 120], app: ['Student records', 80, 1], db: ['The databases', 150, 1], file: ['File storage', 100], vm: ['The virtual machines', 60, 1], mail: ['Email', 140], dc: ['Sign-in', 200], bkp: ['Backup', 0], mon: ['Monitoring', 0], dev: ['The development server', 10], lab: ['The lab computers', 40, 1], print: ['Printing', 25] };
const serviceOf = (d) => SERVICE[(d.hostname || '').match(/^atu-([a-z]+)\d/)?.[1]] || ['The service', 20];
const at = (d) => `${d.hostname} is in ${place(d)}.`;
const people = (n) => n === 0 ? 'nobody' : n === 1 ? '1 user' : `${n} users`, cap = (t) => t[0].toUpperCase() + t.slice(1);

// the ticket for each kind of job. now: users cut off when it arrives; worst: users cut off once `within` seconds have passed
const TICKETS = {
  disk: ({ d, bay }) => { const [s, n, p] = serviceOf(d); return { from: 'Server health alerts', key: d.id, now: 0, worst: n, within: 240, lost: true, where: at(d), text: [`${d.hostname}: disk ${bay} has failed.`, `${s} still work${p ? '' : 's'}, but one more failed disk would lose the data. Replace it. Don’t switch the server off.`], worse: 'A second disk has failed and the data is lost. It is being restored from backup.' }; },
  psu: ({ d, i }) => { const [s, n, p] = serviceOf(d); return { from: 'Power monitoring', key: d.id, now: 0, worst: n, within: 240, where: at(d) + ' The power supplies are at the back.', text: [`${d.hostname}: power supply ${i + 1} is dead.`, `${s} ${p ? 'are' : 'is'} running on the other one. Replace it. Don’t switch the server off.`], worse: 'The second power supply has failed and the server is off.' }; },
  fan: ({ d, i }) => { const [s, n, p] = serviceOf(d); return { from: 'Temperature alarm', key: d.id, now: Math.round(n / 4), worst: n, within: 150, where: at(d), text: [`${d.hostname} is overheating: fan ${i + 1} has stopped.`, `${s} ${p ? 'are' : 'is'} slow for some users. If the server gets too hot, it will shut itself down.`], worse: 'The server got too hot and has shut itself down.' }; },
  memory: ({ d, slot, change }) => { const [s, n, p] = serviceOf(d); return { from: 'System log', key: d.id, now: Math.round(n * 0.4), worst: 0, where: at(d) + ` ${slot} is beside CPU ${slot[5] === 'A' ? '1, on the left' : '2, on the right'}, under the cover and the air shroud.`, text: [`${d.hostname} keeps crashing because of memory module ${slot}.`, `${s} keep${p ? '' : 's'} cutting out. The shutdown is approved (${change}): switch the server off, reseat ${slot}, and switch it back on.`] }; },
  ups: ({ d }) => ({ from: 'Room sensor', key: 'ups', now: 0, worst: 160, within: 210, where: at(d), text: ['A UPS somewhere in the room is saying “Replace battery”.', 'If the mains power dips, everything it protects goes off.'], worse: 'The mains dipped, and the equipment on that UPS went off.' }),
  link: ({ d, sw, port }) => { const [s, n, p] = serviceOf(d); return { from: 'Network monitoring', key: d.id, now: n, worst: 0, where: at(sw), text: [`Nothing can reach ${d.hostname}. ${s} ${p ? 'are' : 'is'} down.`, `The server is running. ${sw.hostname} says its port ${port} has lost the connection: look at the lead.`] }; },
  patch: ({ pp, p, sw, q, desk }) => ({ from: 'Head of Department, URGENT', key: 'desk', now: 1, worst: 0, where: `${at(pp)} ${at(sw)}`, text: [`I have a new colleague starting at desk ${desk} TODAY and there is NO network.`, `Service desk: run a lead from ${pp.hostname} port ${p} to ${sw.hostname} port ${q}.`] }),
};
const TITLE = { disk: 'Failed disk', psu: 'Dead power supply', fan: 'Overheating server', memory: 'Crashing server', ups: 'UPS battery alarm', link: 'Server cut off', patch: 'New desk' };
const PLAN = {
  1: (w) => ['disk', ...w.shuffle(['patch', w.pick(['link', 'fan'])]), w.pick(['ups', 'psu'])],
  2: (w) => [...w.shuffle(['patch', 'fan']), ...w.shuffle(['disk', 'link', w.pick(['psu', 'ups'])]), ...w.shuffle(['memory', w.pick(['psu', 'ups', 'disk'])])],
  3: (w) => [...w.shuffle(['psu', 'link', 'disk']), ...w.shuffle(['fan', 'patch', 'ups']), ...w.shuffle(['memory', 'link', 'disk', 'fan'])],
};
export function makeShift(code, infos, room) {
  const level = levelOf(code), pre = makeJobs(`oncall|${code}|${room}`, infos, []), types = PLAN[level.id](pre), w = makeJobs(`oncall2|${code}|${room}`, infos, types);
  const at = level.waves.flatMap(([m, n]) => { let t = m * 60 + 4 + 12 * w.r(); return Array.from({ length: n }, (_, k) => (t += k ? 9 + 14 * w.r() : 0)); });
  const tickets = w.jobs.map((job, i) => { const t = TICKETS[job.type](job.facts); return { n: i + 1, job, at: Math.round(at[i]), title: TITLE[job.type], ...t, within: t.within && Math.round(t.within * level.pace), status: 'waiting', users: 0 }; });
  return { code, level, tickets };
}

export function initOnCall(ctx) {
  const { ui, infos, room, toast, net } = ctx, info = (id) => infos.find(d => d.id === id), name = (id) => info(id)?.hostname || 'a device';
  let S = null, t0 = 0, now = 0, lost = 0, pct = 0, hints = 0, slips = [], trace = [], ended = false, timer = 0, sawOff = new Set(), added = null, restores = [];

  const ticketOf = (r) => S.tickets.find(t => t.job === r?.job);
  const runner = createRunner({
    name,
    onMistake(_, text) { slips.push({ at: now, text }); pct += SLIP; toast(`Mistake: ${text}`); draw(); },
    onDone(r) { const t = ticketOf(r); close(t, 'done'); toast(`Closed: ${t.title}, in ${clock((t.end - t.at) * 1000)}`); },
    onFail(r, why, id) {
      const t = ticketOf(r); slips.push({ at: now, text: why, big: true });
      if (why.includes('switched off')) { toast(`${name(id)} is off, and it was not on a ticket. Switch it back on!`); draw(); return; }     // counted while it stays off, see impact()
      const n = Math.max(20, serviceOf(info(id))[1]);
      if (t) { t.users = Math.max(n, t.worst || 0); t.status = 'lost'; t.until = now + RESTORE; t.note = 'Your repair took the service down. It is being restored.'; }
      else restores.push({ id, users: n, until: now + RESTORE });
      toast(`Major incident: ${why}`); draw();
    },
  });
  function close(t, how) { t.status = how; t.end = now; t.users = 0; draw(); }

  // everyone cut off at this moment; a device counts once, however many reasons there are
  function impact() {
    const by = new Map(), add = (k, n) => by.set(k, Math.max(by.get(k) || 0, n));
    for (const t of S.tickets) if (t.status === 'open' || t.status === 'lost') add(t.key + (t.key === 'ups' || t.key === 'desk' ? t.n : ''), t.users);
    for (const q of restores) if (q.until > now) add(q.id, q.users);
    for (const id of off()) add(id, Math.max(10, serviceOf(info(id))[1]));
    return Math.min(CAMPUS, [...by.values()].reduce((a, b) => a + b, 0));
  }
  // servers somebody has switched off, except the one with an approved shutdown
  const off = () => infos.filter(d => d.power === false && !S.tickets.some(t => t.status === 'open' && t.job.type === 'memory' && t.key === d.id)).map(d => d.id);
  const uptime = () => Math.max(0, 100 - 100 * lost / (CAMPUS * S.level.minutes * 60) - pct);
  const fmt = (u) => (Math.floor(u * 10) / 10).toFixed(1) + '%';

  // ---- running
  function start(code) {
    if (!isCode(code)) return 'Shift numbers run from 1000 to 9999. Try again';
    S = makeShift(code, infos, room.path); lost = pct = hints = 0; slips = []; trace = []; restores = []; ended = false; added = null; sawOff = new Set(); runner.clear(); ctx.setRoom(new Map()); ctx.view('over');
    t0 = performance.now(); now = 0; clearInterval(timer); timer = setInterval(tick, 250); ui.card(null); tick(); return '';
  }
  // a browser slows its timers down for a page nobody is looking at, so catch up in steps of a second at most
  function tick() { if (!S || ended) return; const t = (performance.now() - t0) / 1000; do step(Math.min(t, now + 1)); while (!ended && now < t); if (!ended) draw(); }
  function step(t) {
    const dt = t - now; now = t;
    for (const q of S.tickets) {
      if (q.status === 'waiting' && now >= q.at && !q.job.faults.some(([id]) => ctx.benched() === id)) arrive(q);
      if (q.status === 'open' && q.within && !q.worse_ && now >= q.end_) {
        q.worse_ = true; q.users = q.worst; toast(`${q.title}: ${q.worse}`);
        if (q.lost) { q.status = 'lost'; q.until = now + RESTORE; q.note = q.worse; for (const r of runner.open()) if (r.job === q.job) runner.stop(r); }
      }
      if (q.status === 'lost' && now >= q.until) { close(q, 'restored'); if (ctx.benched() !== q.job.targets[0]) ctx.mend(q.job.targets[0]); }
    }
    lost += impact() * dt; trace.push([now, impact()]);
    if (now >= S.level.minutes * 60 || S.tickets.every(q => ['done', 'restored'].includes(q.status)) && !off().length) finish();
  }
  function arrive(q) {
    q.status = 'open'; q.users = q.now; q.end_ = now + (q.within || 0); q.at = now;
    for (const [id, f] of q.job.faults) ctx.fault(id, f); applyOps(net, q.job.ops); runner.start(q.job);
    toast(`New ticket: ${q.title}${q.now > 1 ? `, ${people(q.now)} cut off` : ''}`);
  }
  function finish() {
    ended = true; clearInterval(timer); for (const q of S.tickets) if (q.status === 'open' || q.status === 'lost') q.end = now; runner.clear();
    ui.side(null); draw(); setTimeout(report, 900);
  }

  // ---- screens
  function menu() {
    S = null; ended = false; clearInterval(timer); runner.clear(); ui.bar(null); ui.side(null);
    ui.card({ title: 'On Call', text: ['You are the only engineer on shift. Tickets arrive one after another, and they overlap. Each one says how many people are cut off now, and how many will be if you leave it.', 'You decide what to do first. Your score is uptime: 100% means nobody on campus noticed anything.'],
      choices: [...Object.values(SHIFTS).map(l => ({ label: l.name, sub: l.blurb, fn: () => start(code(l.id)) })), { label: 'Key in a shift number', sub: 'Play the same shift as somebody else.', fn: ask }], note: 'Ten minutes means ten minutes: the clock doesn’t stop while you read.', vrNote: true });
  }
  const code = (l) => String((l - 1) * 3 + 1 + Math.floor(Math.random() * 3)) + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  function ask() { ui.card({ title: 'Shift number', text: ['Everyone who keys in the same number gets the same tickets at the same times, so scores can be compared.'], keypad: { len: 4, label: 'Shift number', go: start }, buttons: [{ label: 'Back', fn: menu }] }); }
  const due = (q) => q.within && !q.worse_ ? Math.max(0, q.end_ - now) : null;
  const line = (q) => q.status === 'lost' ? `Being restored, ${clock((q.until - now) * 1000)} left` : due(q) != null && q.worst > q.users ? `${cap(people(q.users))} now, ${q.worst} in ${clock(due(q) * 1000)}` : `${cap(people(q.users))} cut off`;
  const openOnes = () => S.tickets.filter(q => q.status === 'open' || q.status === 'lost');
  function rows() {
    return [...openOnes().map(q => ({ head: q.title, sub: line(q), tone: q.users >= 60 ? 'bad' : due(q) != null && due(q) < 60 ? 'warn' : '', fn: () => show(q) })),
      ...off().map(id => ({ head: `${name(id)} is off`, sub: `${cap(people(Math.max(10, serviceOf(info(id))[1])))} cut off: switch it on`, tone: 'bad', fn: () => ctx.focus(id) })),
      ...restores.filter(q => q.until > now).map(q => ({ head: name(q.id), sub: `Being restored, ${clock((q.until - now) * 1000)} left`, tone: 'bad', fn: () => {} }))];
  }
  function show(q) {
    ui.card({ title: q.title, tone: q.status === 'lost' ? 'bad' : '', text: q.status === 'lost' ? [q.note || q.worse] : [`From: ${q.from}`, ...q.text, ...(q.worse_ ? [q.worse] : [])],
      list: [{ mark: String(q.users), head: q.users === 1 ? 'user is cut off now' : 'users are cut off now', sub: q.status === 'lost' ? 'Nothing you can do: work on something else' : due(q) == null ? 'It won’t get any worse' : q.worst ? `${cap(people(q.worst))} if it fails completely, probably in about ${clock(due(q) * 1000)}` : 'Nobody would notice straight away if it failed completely' }, ...(q.hinted ? [{ mark: '?', head: q.where, sub: '' }] : [])],
      buttons: [...(q.hinted || q.status === 'lost' ? [] : [{ label: `Where is it? (−${HINT}%)`, fn: () => { q.hinted = true; hints++; pct += HINT; show(q); draw(); } }]), { label: 'Back to work', primary: true, fn: () => {} }] });
  }
  function list() { ui.card({ title: openOnes().length ? 'Open tickets' : 'No open tickets', text: openOnes().length ? [] : ['Enjoy it while it lasts.'], choices: rows().map(q => ({ label: q.head, sub: q.sub, fn: q.fn })), buttons: [{ label: 'Close', primary: true, fn: () => {} }] }); }
  function draw() {
    if (!S) return; const n = impact(), left = S.level.minutes * 60 - now;
    ui.bar({ title: ended ? 'Shift over' : `On Call ${S.code}`, tone: n >= 60 && !ended ? 'warn' : '', parts: ended ? [`Uptime ${fmt(uptime())}`] : [`${clock(left * 1000)} left`, n ? `${people(n)} cut off` : 'Nobody cut off', `Uptime ${fmt(uptime())}`],
      buttons: ended ? [{ label: 'Report', fn: report }, { label: 'New shift', fn: menu }] : [{ label: `Tickets (${openOnes().length})`, fn: list }, { label: 'End', fn: quit }] });
    if (!ended) ui.side(rows());
  }
  function quit() { ui.card({ title: 'End the shift now?', text: ['Anything still open is handed over, and your uptime stands as it is.'], buttons: [{ label: 'End it', fn: finish }, { label: 'Keep going', primary: true, fn: () => {} }] }); }

  // ---- afterwards
  // the choice worth talking about: finishing something small while something bigger was open
  function advice() {
    const done = S.tickets.filter(q => q.status === 'done').sort((a, b) => a.end - b.end), out = []; let from = 0;
    for (const q of done) {
      const began = Math.max(from, q.at), other = S.tickets.filter(o => o !== q && o.at <= began && (o.end ?? 1e9) > q.end && o.status !== 'waiting').map(o => ({ o, n: Math.max(o.now, o.worse_ && o.end_ <= q.end ? o.worst : 0) })).sort((a, b) => b.n - a.n)[0];
      if (other && other.n >= Math.max(q.now, 1) * 2 && other.n >= 15) out.push([other.n, `At ${clock(q.end * 1000)} you finished “${q.title}” (${people(q.now)}) while “${other.o.title}” was cutting off ${other.n}.`]); from = q.end;
    }
    const late = S.tickets.filter(q => q.worse_); for (const q of late) out.push([q.worst, `“${q.title}” had ${clock(q.within * 1000)} before it got worse, and it ran out: ${people(q.worst)} cut off.`]);
    return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(q => q[1]);
  }
  function chart() {                                    // users cut off through the shift, with a bar for each ticket
    const NS = 'http://www.w3.org/2000/svg', W = Math.max(270, Math.min(700, innerWidth - 90)), H = 92, T = S.level.minutes * 60, sv = (t, a, x) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (x != null) e.textContent = x; return e; };
    const rowsN = S.tickets.filter(q => q.status !== 'waiting'), full = H + 26 + rowsN.length * 19 + 4, max = Math.max(60, ...trace.map(q => q[1])), x = (t) => 4 + (W - 8) * Math.min(t, T) / T, s = sv('svg', { viewBox: `0 0 ${W} ${full}`, role: 'img', 'aria-label': 'Users cut off through the shift' }); s.style.cssText = 'width:100%;display:block;margin-top:12px';
    for (let m = 0; m <= T; m += 60) { s.append(sv('line', { x1: x(m), x2: x(m), y1: 0, y2: full - 4, stroke: '#2A2E2F' })); if (m % 120 === 0) s.append(sv('text', { x: x(m) + 4, y: H + 16, fill: '#969B9C', 'font-size': 12 }, `${m / 60} min`)); }
    let d = `M${x(0)} ${H}`, y0 = 0; for (const [t, n] of trace) { if (n !== y0) { d += ` L${x(t).toFixed(1)} ${(H - y0 / max * (H - 14)).toFixed(1)} L${x(t).toFixed(1)} ${(H - n / max * (H - 14)).toFixed(1)}`; y0 = n; } }
    d += ` L${x(now)} ${(H - y0 / max * (H - 14)).toFixed(1)} L${x(now)} ${H} Z`; s.append(sv('path', { d, fill: '#ffb02055', stroke: '#ffb020', 'stroke-width': 1.5 }), sv('text', { x: 6, y: 12, fill: '#ECEDEC', 'font-size': 12 }, `Users cut off (most: ${Math.max(...trace.map(q => q[1]), 0)})`));
    rowsN.forEach((q, i) => { const y = H + 26 + i * 19, a = x(q.at), b = Math.max(a + 3, x(q.end ?? now)), ok = q.status === 'done', name = `${q.title}${ok || W < 480 ? '' : ': ' + (q.status === 'restored' ? 'lost, restored' : 'handed over')}`, wide = name.length * 6.6; s.append(sv('rect', { x: a, y, width: b - a, height: 14, rx: 3, fill: ok ? '#2E5E5B' : '#8a3a32' })); if (q.worse_) s.append(sv('rect', { x: Math.min(b - 2, x(q.end_)), y, width: Math.max(2, b - x(q.end_)), height: 14, rx: 3, fill: '#c0503f' })); const at = b + 6 + wide < W ? [b + 6, 'start', '#cdd3d9'] : a - 6 - wide > 0 ? [a - 6, 'end', '#cdd3d9'] : [a + 6, 'start', '#ffffff'];                 // beside the bar, or on it if there is no room
      s.append(sv('text', { x: at[0], y: y + 11.5, 'text-anchor': at[1], fill: at[2], 'font-size': 12.5 }, name)); });
    return s;
  }
  function report() {
    const u = uptime(), done = S.tickets.filter(q => q.status === 'done').length, never = S.tickets.filter(q => q.status === 'waiting').length, word = !done ? 'Nobody answered the phone' : u >= 99 ? 'Hardly anyone noticed' : u >= 97 ? 'A good shift' : u >= 92 ? 'They noticed' : 'A long day';
    const say = advice(), big = slips.filter(q => q.big);
    ui.card({ title: `${word}: ${fmt(u)} uptime`, wide: true, tone: done && u >= 97 ? 'good' : '', text: [`Shift ${S.code}, ${S.level.name.toLowerCase()}. ${done} of ${S.tickets.length - never} tickets closed, ${hints} hint${hints === 1 ? '' : 's'}, ${slips.length} mistake${slips.length === 1 ? '' : 's'}.`],
      node: chart, list: [...say.map(t => ({ mark: '→', head: t, sub: '' })), ...(say.length || !done ? [] : [{ mark: '✓', tone: 'ok', head: 'You worked on what mattered most, in the right order.', sub: '' }]), ...big.slice(0, 2).map(q => ({ mark: '✕', tone: 'no', head: q.text, sub: `At ${clock(q.at * 1000)}` }))],
      field: added || !done ? null : { label: 'Leaderboard name (a nickname or initials)', value: LB.lastName(), max: 24 },
      note: added ? `You’re number ${added.rank} of ${added.of} on “${S.level.name}”. Give someone else the shift number ${S.code} and see if they can beat it.` : 'The chart shows how many people were cut off. Each bar runs from when a ticket arrived to when it was closed; red ones never were.',
      buttons: [{ label: 'New shift', fn: menu }, { label: 'Same shift again', fn: () => start(S.code) }, ...(added || !done ? [{ label: 'Close', primary: true, fn: () => {} }] : [{ label: 'Add to the leaderboard', primary: true, fn: add }])] });
  }
  async function add(field) {
    const nm = LB.cleanName(field); if (!nm) { report(); toast('Type a nickname first'); return; }
    try { added = await LB.add({ scenario: 'oncall' + S.level.id, title: `On Call: ${S.level.name}`, room: room.path, roomName: room.name, name: nm, pct: Math.round(uptime() * 100), ms: Math.round(now * 1000), hints, mistakes: slips.length }); } catch (e) { toast(e.message); }
    report();
  }

  setTimeout(menu, 0);
  return {
    onEvent(id, ev, arg) {
      if (!S || ended) return;
      if (S.tickets.some(t => t.status === 'lost' && t.job.targets.includes(id)) || restores.some(q => q.id === id && q.until > now)) return;      // already down: putting it back together is not a mistake
      runner.event(id, ev, arg); draw();
    },
    gate: () => !S ? 'Start a shift first' : null,
    state: () => S && { code: S.code, now, lost, uptime: uptime(), impact: impact(), hints, slips, ended, off: off(), tickets: S.tickets.map(q => ({ n: q.n, type: q.job.type, title: q.title, status: q.status, at: q.at, end: q.end, users: q.users, now: q.now, worst: q.worst, within: q.within, targets: q.job.targets, faults: q.job.faults, stages: q.job.stages, ops: q.job.ops, text: q.text })) },
    start, _skip: (s) => { t0 -= s * 1000; },
  };
}
