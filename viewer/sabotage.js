// Sabotage (?game=sabotage): one side breaks the room, the other side puts it right.
//   two teams   Team A spends 10 points on faults and writes the ticket, Team B fixes the room; then they swap, and the
//               faster repair wins. The broken room goes to the other team on the same screen, by a 12-digit room code
//               that can be read out, or by a link that carries the ticket too (&s=<code>&t=<ticket>).
//   one player  Ray the rabbit does the breaking. A 4-digit number gives everyone the same faults.
// What can be broken, the codes and Ray's choices are in mischief.js; the marking of repairs is in jobs.js.
import { makeMischief, BUDGET, MOST, RAY } from './mischief.js';
import { createRunner } from './jobs.js';
import { isCode } from './duo.js';
import { serviceOf } from './kinds.js';
import { clock } from './gameui.js';
import * as LB from './leaderboard.js';

const TEAM = ['A', 'B'], HINT = 30, SLIP = 60, OUTAGE = 180;               // seconds added
const NET = ['plug', 'replug', 'unplug', 'unplug_own', 'link', 'away', 'reseat'];
const cap = (t) => t[0].toUpperCase() + t.slice(1), count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function initSabotage(ctx) {
  const { ui, infos, room, toast, net } = ctx, info = (id) => infos.find(d => d.id === id), name = (id) => info(id)?.hostname || 'a device';
  const X = makeMischief(infos, room.path), base = X.base;
  let phase = 'menu', plan = [], ticket = '', ray = null, match = null;     // phase: menu, set, hand, ray, fix, over
  let t0 = 0, now = 0, timer = 0, hints = 0, hintAt = new Map(), slips = [], done = new Map(), lost = new Map(), added = null, warned = '', won = false;

  const breaker = () => TEAM[match ? match.round : 0], fixer = () => TEAM[match ? 1 - match.round : 1];
  const left = () => BUDGET - X.cost(plan), pts = (n) => count(n, 'point');

  // ---- putting the faults into the room
  function build() {
    ctx.setRoom(new Map(plan.filter(o => o.faults).map(o => [o.id, o.faults])), (n) => plan.forEach(o => o.ops?.(n)));
    for (const o of plan) if (o.type === 'off') ctx.power(o.id, false);
  }
  const wire = () => { ctx.leads.prepare([]); plan.forEach(o => o.ops?.(net)); ctx.leads.touch(); };
  function put(o) { plan.push(o); if (o.faults) ctx.fault(o.id, o.faults); else if (o.type === 'off') ctx.power(o.id, false); else wire(); }
  function undo(o) { plan = plan.filter(q => q !== o); if (o.faults) ctx.mend(o.id); else if (o.type === 'off') ctx.power(o.id, true); else wire(); }

  // ---- the way in
  function menu() {
    phase = 'menu'; clearInterval(timer); runner.clear(); plan = []; ticket = ''; ray = null; match = null; ctx.setRoom(new Map()); ui.bar(null);
    ui.card({ title: 'Sabotage', text: ['One side breaks the room. The other side finds out what was done and puts it right.'],
      choices: [{ label: 'Two teams', sub: `Team A spends ${BUDGET} points on faults and writes the ticket. Team B fixes the room. Then you swap.`, fn: () => { match = { round: 0, res: [] }; setUp(); } },
        { label: 'Play against Ray', sub: 'One player. A rabbit has been at the racks.', fn: rayMenu },
        { label: 'Key in a room code', sub: 'The other team broke the room on another device.', fn: () => askRoom([]) }], vrNote: true });
  }

  // ---- breaking the room
  function setUp() {
    phase = 'set'; plan = []; ticket = ''; ray = null; ctx.setRoom(new Map()); ctx.view('over');
    ui.card({ title: `Team ${breaker()}: break the room`, text: [`Team ${fixer()} must not look.`, `You have ${pts(BUDGET)} and up to ${MOST} faults. Select a device in the room, or find it in Devices, then choose “Break it”.`, 'The harder a fault is to find, the more it costs.'], buttons: [{ label: 'Back', fn: menu }, { label: 'Start breaking', primary: true, fn: draw }] });
    draw();
  }
  function breakIt() {
    const id = ctx.selected(), list = id ? X.forDevice(id) : []; if (!list.length) { toast(id ? 'Nothing here can be broken. Try a server, a switch, a patch panel or a UPS' : 'Select a device first: tap it, or find it in Devices'); return; }
    const mine = plan.filter(o => o.id === id);
    ui.card({ title: `Break ${name(id)}`, text: [plan.length >= MOST ? `You have ${MOST} faults, and that is the most.` : `You have ${pts(left())} left.`],
      choices: [...mine.map(o => ({ label: `Undo: ${o.what}`, sub: `Gives you ${pts(o.cost)} back.`, on: true, fn: () => { undo(o); draw(); breakIt(); } })),
        ...list.filter(o => !mine.includes(o)).map(o => ({ label: `${o.label} (${pts(o.cost)})`, sub: X.clash(o, plan) ? 'Not together with what you have already done here.' : o.effect, off: o.cost > left() || plan.length >= MOST || X.clash(o, plan), fn: () => { put(o); toast(`${name(id)}: ${o.what}. ${pts(left())} left`); draw(); } }))],
      buttons: [{ label: 'Leave it', fn: () => {} }] });
  }
  function faults() {
    ui.card({ title: plan.length ? 'What you have done' : 'Nothing is broken yet', text: [plan.length ? `${pts(left())} left. Choose one to undo it.` : 'Select a device, then choose “Break it”.'],
      choices: plan.map(o => ({ label: `${name(o.id)}: ${o.what}`, sub: pts(o.cost), fn: () => { undo(o); draw(); faults(); } })), buttons: [{ label: 'Close', primary: true, fn: () => {} }] });
  }
  function write() {
    if (!plan.length) { toast('Break something first'); return; }
    ui.card({ title: 'Write the ticket', text: [`You are a confused member of staff. Say what you noticed, not what is wrong, and name no devices. It is all Team ${fixer()} will have to go on.`],
      field: { label: 'Ticket', rows: 4, max: 400, value: ticket, hint: 'Hello IT, everything was fine until lunch, and now…', onInput: (v) => { ticket = v; } },
      list: plan.map(o => ({ mark: '·', head: o.notice, sub: `${name(o.id)}: ${o.what}` })), note: 'The list is what people would notice. Leave the ticket empty and one will be written for you. In a headset, say it out loud instead.',
      buttons: [{ label: 'Back', fn: draw }, { label: 'Hand over', primary: true, fn: hand }] });
  }

  // ---- handing it over
  function hand() {
    phase = 'hand'; if (!ticket.trim()) ticket = X.ticket(plan, X.encode(plan)); ui.bar(null); ctx.setRoom(new Map()); ctx.view('over');
    ui.card({ title: 'The room is broken', text: [`Give this screen to Team ${fixer()}. The clock starts when they press Start.`], buttons: [{ label: 'Use another device', fn: other }, { label: 'Start', primary: true, fn: begin }] });
  }
  const spaced = (c) => c.replace(/(\d{4})(?=\d)/g, '$1 ');
  function other() {
    match.gave = true;                                                      // from now on the two teams are on their own devices
    const code = X.encode(plan), path = `viewer/index.html?room=${room.path}&game=sabotage&s=${code}&t=${encodeURIComponent(ticket.trim())}`;
    ui.card({ title: 'Room code', text: ['On the other device: open Games, start Sabotage, and choose “Key in a room code”. The code holds the faults but not the ticket, so read the ticket out.'], big: spaced(code), node: () => share(path), buttons: [{ label: 'Ticket', fn: () => ui.card({ title: 'Read this out', text: [ticket], buttons: [{ label: 'Back', primary: true, fn: other }] }) }, match.round === 0 ? { label: 'Key in their code', fn: () => askRoom([]) } : { label: 'New game', fn: menu }, { label: 'Back', fn: hand }] });
  }
  // the link and its QR code (on the page only): these carry the ticket as well
  function share(path) {
    const box = document.createElement('div'), row = document.createElement('div'), inp = document.createElement('input'), b = document.createElement('button'), qr = document.createElement('div'), p = document.createElement('p');
    p.textContent = 'Or send this link. It has the ticket in it.'; p.style.margin = '14px 0 6px'; row.style.cssText = 'display:flex;gap:8px'; inp.readOnly = true; inp.setAttribute('aria-label', 'Link to the broken room'); inp.onfocus = () => inp.select(); inp.onkeydown = (e) => e.stopPropagation(); b.textContent = 'Copy'; qr.style.cssText = 'margin-top:12px;color:var(--mute);font-size:13px'; row.append(inp, b); box.append(p, row, qr);
    import('../games/common.js').then(({ publicURL, qrInto }) => {
      const url = publicURL(path); inp.value = url; b.onclick = async () => { try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; } catch (e) { inp.focus(); toast('Press Ctrl+C (or ⌘C) to copy it'); } };
      qrInto(qr, url, 3).then(() => { const i = qr.querySelector('img'); if (i) i.style.cssText = 'display:block;width:170px;height:170px;border-radius:8px;image-rendering:pixelated'; });
    }).catch(() => { row.remove(); p.remove(); });
    return box;
  }
  function askRoom(got, wrong) {
    phase = 'menu';
    ui.card({ title: 'Room code', text: [wrong ? 'That code doesn’t work. Check it with the other team and key it in again.' : got.length ? `So far: ${got.join(' ')}` : `Ask the other team for the ${X.groups * 4} digits. Both sides must have the same room open.`],
      keypad: { len: 4, label: `Digits ${got.length * 4 + 1} to ${got.length * 4 + 4}`, go: (s) => { const all = [...got, s]; if (all.length < X.groups) askRoom(all); else { const list = X.decode(all.join('')); if (list) opened(list, ''); else askRoom([], true); } return ''; } },
      buttons: [got.length ? { label: 'Start again', fn: () => askRoom([]) } : { label: 'Back', fn: () => match?.gave ? other() : menu() }] });
  }
  function opened(list, text) {
    phase = 'hand'; plan = list; ticket = text; ray = null; match = { round: 0, res: [], away: true, last: !!match?.gave };          // last: this team has already broken a room ctx.view('over');
    ui.card({ title: 'The room is broken', text: [`${count(plan.length, 'fault')}, worth ${pts(X.cost(plan))}. ${text ? 'You get the ticket when you start.' : 'Ask the other team to read you the ticket.'}`, 'The clock starts when you press Start.'], buttons: [{ label: 'Start', primary: true, fn: begin }], vrNote: true });
  }

  // ---- Ray
  function rayMenu() {
    ui.card({ title: 'Play against Ray', text: ['Ray lives in the cardboard box. When nobody is looking he gets out, and he chews.'],
      choices: [...Object.values(RAY).map(l => ({ label: l.name, sub: l.blurb, fn: () => startRay(newCode(l.id)) })), { label: 'Key in a number', sub: 'Get the same faults as somebody else.', fn: () => ui.card({ title: 'Ray number', text: ['Everyone who keys in the same number gets the same faults, so times can be compared.'], keypad: { len: 4, label: 'Ray number', go: startRay }, buttons: [{ label: 'Back', fn: rayMenu }] }) }],
      buttons: [{ label: 'Back', fn: menu }] });
  }
  const newCode = (l) => String((l - 1) * 3 + 1 + Math.floor(Math.random() * 3)) + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  function startRay(code) {
    if (!isCode(code)) return 'Ray numbers run from 1000 to 9999. Try again';
    const level = code[0] <= '3' ? 1 : code[0] <= '6' ? 2 : 3; ray = { code, level: RAY[level] }; match = null; plan = X.ray(code, level); ticket = X.ticket(plan, code, true); phase = 'ray'; ctx.setRoom(new Map()); ui.card(null);
    const box = ctx.egg?.box(); if (!box) { begin(); return ''; }
    const c = box.center, n = box.normal; ctx.goView([c.x + 0.75 * n.z, c.y + 0.75, c.z + n.z * 1.75], [c.x - 0.1 * n.z, c.y - 0.05, c.z + n.z * 0.35]);
    ui.bar({ title: 'Something is moving', parts: [`Watch the box in rack ${box.rack}`], buttons: [{ label: 'Skip', fn: () => { if (phase === 'ray') begin(); } }] });
    setTimeout(() => { if (phase === 'ray') ctx.egg.escape(6, () => { if (phase === 'ray') begin(); }); }, 1100); return '';
  }

  // ---- putting it right
  const runner = createRunner({
    name, onMistake: (_, text) => slip(text),
    onDone: (r) => settle(r.job.o),
    onFail(r, why, id) { slips.push({ at: now, text: why, big: true }); if (r) { lost.set(r.job.o, now); ctx.mend(id); } toast(`Outage: ${why}${r ? '' : ' Switch it back on'}`); },
  });
  function slip(text) { slips.push({ at: now, text }); toast(`Mistake: ${text}`); }
  const open = () => plan.filter(o => !done.has(o) && !lost.has(o));
  function settle(o) { done.set(o, now); const n = open().length; toast(`Put right: ${name(o.id)}. ${n ? `${count(n, 'fault')} left` : 'That was the last one'}`); }
  function begin() {
    phase = 'fix'; build(); runner.clear(); hints = 0; hintAt = new Map(); slips = []; done = new Map(); lost = new Map(); added = null; warned = '';
    for (const o of plan) if (o.stages) runner.start({ o, targets: [o.id], stages: o.stages, judge: o.judge });
    t0 = performance.now(); now = 0; clearInterval(timer); timer = setInterval(() => { now = (performance.now() - t0) / 1000; draw(); }, 500); ctx.view('over'); showTicket(); draw();
  }
  function showTicket() {
    ui.card({ title: ray ? 'Ray was here' : 'Ticket', text: ticket ? [ticket] : ['The other team reads you the ticket.'], list: [...hintAt].map(([o, k]) => ({ mark: '?', head: clue(o, k), sub: '' })),
      note: `${count(plan.length, 'fault')} to find. “Records” shows what should be plugged into a device, and its log. A hint adds ${HINT} seconds, a mistake 1 minute and an outage 3 minutes.`, buttons: [{ label: 'Get to work', primary: true, fn: () => {} }] });
  }
  function records() {
    const id = ctx.selected(), d = id && info(id), k = d && X.kind(id);
    if (!d || !['server', 'switch', 'patch', 'ups'].includes(k)) {
      ui.card({ title: 'Records', text: ['Select a server, a switch, a patch panel or a UPS, then open the records again.', 'Desks are wired to the patch panels:'], lines: X.desks.map(q => ({ a: q.d.hostname, b: `desks ${q.from} to ${q.to}` })), buttons: [{ label: 'Close', primary: true, fn: () => {} }] }); return;
    }
    const lines = X.used(id).map(p => { const e = base.far(id, p); return { a: `Port ${p}`, b: `${name(e.id)} port ${e.port}` }; }), f = open().find(o => o.id === id && o.log), text = [];
    if (k === 'server') text.push(`What runs on it: ${serviceOf(d)[0].replace(/^The /, '').toLowerCase()}.`); if (k === 'patch') { const q = X.desks.find(z => z.d.id === id); text.push(`Ports 1 to 24 are desks ${q.from} to ${q.to}.`); }
    if (k === 'server' || k === 'ups') text.push(`Log: ${f ? f.log : d.power === false ? 'No answer: the server is off.' : 'nothing to report.'}`); if (lines.length) text.push('What should be plugged in:');
    ui.card({ title: `Records: ${d.hostname}`, wide: lines.length > 8, text, lines, buttons: [{ label: 'Close', primary: true, fn: () => {} }] });
  }
  const clue = (o, k) => k === 1 ? { front: `Look along the front of row ${info(o.id).rack[0]}.`, back: `Look at the back of row ${info(o.id).rack[0]}, from the hot aisle.`, cable: `It is something about the leads in row ${info(o.id).rack[0]}.` }[o.side] : k === 2 ? `It is in rack ${info(o.id).rack}.` : `${name(o.id)}: ${o.what}.`;
  function hint() {
    const o = open().find(q => (hintAt.get(q) || 0) < 3); if (!o) { toast(open().length ? 'You have had every hint' : 'All the faults are fixed: something else is out of place'); return; }
    const k = (hintAt.get(o) || 0) + 1; hintAt.set(o, k); hints++; ui.card({ title: `Hint ${hints}`, text: [clue(o, k)], note: `Adds ${HINT} seconds. The hints you have had are kept with the ticket.`, buttons: [{ label: 'Thanks', primary: true, fn: () => {} }] }); draw();
  }
  // is a lead back where the records say?
  function netEvent(id, ev, arg) {
    const h = net.held();
    if (ev === 'unplug' && h?.was) { const e = h.ends.find(Boolean), y = base.far(h.was.id, h.was.port); if (e && y && y.id === e.id && y.port === e.port) slip(`Unplugged a lead that was where it should be (${name(h.was.id)} port ${h.was.port})`); }
    if (ev === 'link') { const [a, b] = arg.split('=').map(t => { const i = t.lastIndexOf(':'); return { id: t.slice(0, i), port: +t.slice(i + 1) }; }); const was = net.at(a.id, a.port)?.lead.was; if (was && [a, b].some(e => e.id === was.id && e.port === was.port)) return;       // back where it came from: no harm done
      if (a.id === id && !(base.far(a.id, a.port)?.id === b.id && base.far(a.id, a.port)?.port === b.port)) slip(`The records have no lead between ${X.portText(a)} and ${X.portText(b)}`); }
  }
  // anything still out of place once the faults are fixed: ports, servers that are off, a device on the bench
  function loose() {
    if (net.held()) return 'There is still a lead in your hand'; const p = net.differs(base)[0]; if (p) return `${X.portText(p)} is not as the records say`;
    const d = infos.find(q => q.power === false); if (d) return `${d.hostname} is still off`; const b = ctx.benched(); return b ? `${name(b)} is still on the bench` : '';
  }
  function check() {
    if (phase !== 'fix') return; for (const o of open()) if (o.fixed?.(net)) settle(o);
    if (open().length) return; const q = loose(); if (!q) finish(true); else if (q !== warned) { warned = q; toast(`Nearly there. ${q}`); }
  }
  const outages = () => slips.filter(q => q.big).length, mistakes = () => slips.length - outages(), total = () => Math.floor(now + hints * HINT + mistakes() * SLIP + outages() * OUTAGE);
  function giveUp() { ui.card({ title: 'Give up?', text: ['You will see what was done, and this repair counts as not finished.'], buttons: [{ label: 'Give up', fn: () => finish(false) }, { label: 'Keep looking', primary: true, fn: () => {} }] }); }
  function finish(ok) {
    now = (performance.now() - t0) / 1000; phase = 'over'; clearInterval(timer); runner.clear(); won = ok; if (match) match.res[match.round] = { ok, total: total() }; ui.card(null); draw();
    if (ok && ray) ctx.egg?.escape(12); setTimeout(result, ok ? 1500 : 200);
  }
  const did = () => plan.map(o => ({ mark: done.has(o) ? '✓' : '✕', tone: done.has(o) ? 'ok' : 'no', head: `${name(o.id)}: ${o.what}`, sub: done.has(o) ? `Put right at ${clock(done.get(o) * 1000)}. ${o.learn}` : lost.has(o) ? `Lost to an outage at ${clock(lost.get(o) * 1000)}. ${o.learn}` : o.learn }));
  function result() {
    const ok = won, t = clock(total() * 1000), sum = `${clock(now * 1000)} on the clock, ${count(hints, 'hint')}, ${count(mistakes(), 'mistake')}${outages() ? `, ${count(outages(), 'outage')}` : ''}.`;
    if (match) {
      const [a, b] = match.res, who = `Team ${fixer()}`, two = !!(a && b), win = !two ? -1 : a.ok && b.ok ? (a.total === b.total ? -1 : a.total < b.total ? 1 : 0) : a.ok ? 1 : b.ok ? 0 : -1;       // res[0] is Team B's repair, res[1] Team A's
      const say = match.last ? ['Compare this with the other team’s time. The faster repair wins.'] : !two ? [match.away ? `Tell the other team your time. Now swap: you break the room, and they have to beat ${ok ? t : 'that'}.` : `Now swap: Team ${fixer()} breaks the room, and Team ${breaker()} has to ${ok ? `beat ${t}` : 'finish the repair'}.`]
        : [win < 0 ? 'Nobody wins this one.' : a.ok && b.ok ? `Team ${TEAM[win]} wins by ${clock(Math.abs(a.total - b.total) * 1000)}.` : `Team ${TEAM[win]} wins: the other team didn’t finish.`];
      ui.card({ title: ok ? `${match.away ? 'Your time' : who}: ${t}` : `${match.away ? 'You' : who} did not finish`, wide: true, tone: ok ? 'good' : '', text: [...say, sum], list: did(), buttons: two || match.last ? [{ label: 'Close', fn: () => {} }, { label: 'New game', primary: true, fn: menu }] : [{ label: 'Stop here', fn: menu }, { label: 'Swap sides', primary: true, fn: swap }] }); return;
    }
    ui.card({ title: ok ? `Ray 0, you 1: ${t}` : 'Ray wins', wide: true, tone: ok ? 'good' : '', text: [`Ray number ${ray.code}, ${ray.level.name.toLowerCase()}. ${sum}`], list: did(), field: ok && !added ? { label: 'Leaderboard name (a nickname or initials)', value: LB.lastName(), max: 24 } : null,
      note: added ? `You’re number ${added.rank} of ${added.of} on “${ray.level.name}”. Give someone else the number ${ray.code} and see if they are faster.` : '', buttons: [{ label: 'New game', fn: menu }, ...(ok && !added ? [{ label: 'Add to the leaderboard', primary: true, fn: add }] : [{ label: 'Close', primary: true, fn: () => {} }])] });
  }
  function swap() { match = { ...match, away: false, round: 1 - match.round }; if (match.round === 0) match.res = []; setUp(); }
  async function add(field) {
    const nm = LB.cleanName(field); if (!nm) { result(); toast('Type a nickname first'); return; }
    try { added = await LB.add({ scenario: 'ray' + ray.level.id, title: `Against Ray: ${ray.level.name}`, room: room.path, roomName: room.name, name: nm, ms: Math.round(now * 1000), hints, mistakes: mistakes() + outages() * 3 }); } catch (e) { toast(e.message); }
    result();
  }

  function draw() {
    if (phase === 'set') { const id = ctx.selected(), can = id && X.forDevice(id).length; ui.bar({ title: `Team ${breaker()} breaks the room`, parts: [`${pts(left())} left`, count(plan.length, 'fault')], buttons: [{ label: can ? `Break ${name(id)}` : 'Break it', on: !!can, fn: breakIt }, { label: 'What you did', fn: faults }, { label: 'Done', on: !!plan.length && !can, fn: write }] }); }
    if (phase === 'fix') ui.bar({ title: ray ? `Ray ${ray.code}` : 'Sabotage', tone: '', parts: [clock(now * 1000), `${done.size + lost.size} of ${plan.length} fixed`, `Mistakes ${slips.length}`], buttons: [{ label: 'Ticket', fn: showTicket }, { label: 'Records', fn: records }, { label: 'Hint', fn: hint }, { label: 'Give up', fn: giveUp }] });
    if (phase === 'over') ui.bar({ title: 'Sabotage', parts: ['Repair over'], buttons: [{ label: 'Result', fn: result }, { label: 'New game', fn: menu }] });
  }

  const Q = new URLSearchParams(location.search), sent = X.decode((Q.get('s') || '').replace(/\D/g, ''));
  setTimeout(() => { if (sent) opened(sent, (Q.get('t') || '').slice(0, 400)); else menu(); if (Q.get('s') && !sent) toast('That link is damaged. Ask the other team for the room code'); }, 0);
  return {
    exchange: true, onSelect: () => { if (phase === 'set') draw(); },
    // added to what tapping a port says
    record(id, p) { if (phase !== 'fix') return ''; const y = base.far(id, p), x = net.far(id, p); return !y ? ', but the records say this port is empty' : x && x.id === y.id && x.port === y.port ? ', as recorded' : `, but the records say ${X.portText(y)}`; },
    onEvent(id, ev, arg) {
      if (phase !== 'fix') return;
      if (NET.includes(ev)) netEvent(id, ev, arg); else if (![...lost.keys()].some(o => o.id === id)) runner.event(id, ev, arg);
      check(); draw();
    },
    gate: () => phase === 'fix' || phase === 'over' ? null : phase === 'set' ? 'Choose “Break it” at the top to break this' : 'Press Start first',
    state: () => ({ phase, ticket, code: plan.length ? X.encode(plan) : null, ray: ray?.code, now, total: total(), hints, slips, done: done.size, lost: lost.size, match, loose: phase === 'fix' ? loose() : '', plan: plan.map(o => ({ type: o.type, id: o.id, cost: o.cost, what: o.what, faults: o.faults, stages: o.stages, touch: o.touch, open: !done.has(o) && !lost.has(o) })) }),
    _: { X, put: (type, id) => { const o = X.forDevice(id).find(q => q.type === type); put(o); draw(); return o.what; }, startRay, begin, opened, _skip: (s) => { t0 -= s * 1000; } },
  };
}
