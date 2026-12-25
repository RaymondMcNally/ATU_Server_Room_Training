// Control Room and Floor: a game for two people who can only talk.
// One is in the room (headset or second computer) and sees the equipment; the other is at a laptop with the tickets,
// the records and the manual, and sees nothing of the room. There is no link between the two screens: both build the
// same shift from a 4-digit game code, and short codes read aloud keep them in step:
//   permit number      Control -> Floor   starts a job in the room
//   completion code    Floor -> Control   closes its ticket (and tells Control how many mistakes were made)
// This file makes the shift. viewer/floor.js runs it in the room, games/control.html runs the desk.
import { classify } from './kinds.js';
import { createNet, portCount, OWN_COLOUR } from './net.js';

export const LEVELS = {
  1: { id: 1, name: 'Starter', jobs: 3, par: 12, blurb: 'Three jobs. Every alarm in the room is one of yours.' },
  2: { id: 2, name: 'Standard', jobs: 4, par: 18, blurb: 'Four jobs. Some alarms in the room must be left alone: check the notices.' },
  3: { id: 3, name: 'Expert', jobs: 5, par: 24, blurb: 'Five jobs from the full list, with more false trails.' },
};
// the first digit of a game code sets the level, so the Floor only ever keys in four numbers
export const levelOf = (code) => LEVELS[code[0] <= '3' ? 1 : code[0] <= '6' ? 2 : 3];
export const isCode = (s) => /^[1-9]\d{3}$/.test(s);
export function newCode(level) { const n = (k) => Math.floor(Math.random() * k); return String((level - 1) * 3 + 1 + n(3)) + String(n(1000)).padStart(3, '0'); }
export const PENALTY_INCIDENT = 3;             // a major incident counts as three mistakes

const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
export const place = (d) => `rack ${d.rack}, U${d.u_bottom}${d.height_u > 1 ? '–U' + d.u_top : ''}`;

// memory error logs name a bank; the board names a slot
export const bankSlot = (n) => (n < 12 ? 'A' : 'B') + [1, 7, 2, 8, 3, 9, 4, 10, 5, 11, 6, 12][n % 12];
const ROLE_NAMES = { web: 'website', app: 'student records app', db: 'database', file: 'file storage', vm: 'virtual machine', mail: 'email', dc: 'sign-in', bkp: 'backup', mon: 'monitoring', dev: 'development', lab: 'lab', print: 'printing' };
const roleOf = (d) => (d.hostname || '').match(/^atu-([a-z]+)\d/)?.[1];
const LOOK = { dell: 'hexagon grille', hpe: 'flat slats', generic: 'open frame, drives showing' };

// ---------------------------------------------------------------- changes to the patching that a job needs
export function applyOps(net, ops) {
  for (const o of ops || []) {
    if (o.op === 'free') net.free(o.id, o.ports);
    else if (o.op === 'loosen') net.loosen(o.id, o.port);
    else if (o.op === 'reseat') net.reseat(o.id, o.port);
    else if (o.op === 'add') net.add(o.a, o.b, o.colour, !!o.own, o.tag || null);
    else if (o.op === 'removeTag') net.removeTag(o.tag);
  }
}

// ---------------------------------------------------------------- the kinds of job
// each returns null if this room can't offer it, or { faults, ops, done, targets, stages, asks, judge, ticket, hints, learn }
// `c` is the shift being built: r (random), pick, server(filter), used, net, spares, level, known(text), byId
const JOBS = {
  disk(c) {
    const d = c.server(); if (!d) return null;
    const two = d.height_u >= 2, bay = c.n(two ? 12 : 4);
    const where = two ? ['bottom row', 'middle row', 'top row'][Math.floor(bay / 4)] : bay < 2 ? 'left half' : 'right half';
    const part = c.spares.disk.rows.find(q => q[0] === `${two ? '2U' : '1U'} server, ${where}`)[1];
    c.decoy((q) => q.server((x) => x.height_u === d.height_u), (x) => ({ f: { drive: c.n(x.height_u >= 2 ? 12 : 4) }, text: 'Failed disk is known. The owner is copying the data off first. Do not touch it.' }));
    return {
      title: 'Failed disk', priority: 'P2', from: 'Server health alerts', targets: [d.id], faults: [[d.id, { drive: bay }]],
      ticket: [`A server with service tag ${d.serviceTag} says one of its disks has failed. It is still running, but the data has no protection left.`, 'The alert did not record which disk.', 'Replace the failed disk. The server must stay on.'],
      stages: [[{ id: d.id, ev: 'drive_out_faulty' }], [{ id: d.id, ev: 'drive_replaced' }], [{ id: d.id, ev: 'bezel_on' }, { id: d.id, ev: 'return_rack' }]],
      asks: { drive_out_faulty: { q: 'Four spare disks are on the trolley. Which one does Control want?', kind: 'disk', part } },
      judge: (id, e) => id === d.id && e === 'power_off' ? 'Shut the server down: disks can be swapped while it runs' : null,
      hints: ['Search the asset register for the service tag. It gives you the name, the rack and the U position.', `It is ${d.hostname}, in ${place(d)}. Ask the Floor to read the name label back to you before touching anything.`, `On the bench with the bezel off, one drive has an amber light. Ask which part of the front it is in: that decides the spare (${part} if it is in the ${where}).`],
      facts: { d, bay }, learn: ['Pull only the disk with the amber light. While one disk is missing, removing a second one loses all the data.'],
    };
  },
  psu(c) {
    // a rack where two servers will show the same alarm, only one of them ours
    const racks = c.shuffle([...new Set(c.free('server').map(d => d.rack))]).filter(k => c.free('server').filter(d => d.rack === k).length >= (c.level > 1 ? 2 : 1));
    if (!racks.length) return null; const rack = racks[0];
    const d = c.server((x) => x.rack === rack), i = c.n(2), style = classify(d.type).style, look = `${LOOK[style]}, ${d.height_u}U`;
    const part = c.spares.psu.rows.find(q => q[0] === `Server: ${look}`)[1];
    c.decoy((q) => q.server((x) => x.rack === rack), () => ({ f: { psu: c.n(2) }, text: 'One power supply is dead. The new one is on order. Leave it running.' }), true);
    return {
      title: 'One power supply down', priority: 'P2', from: 'Power monitoring', targets: [d.id], faults: [[d.id, { psu: i }]],
      ticket: [`The power strips in rack ${rack} show a server drawing from only one of its two power supplies.`, 'The strips cannot tell us which server it is.', 'Find it, and replace the dead supply. Do not interrupt the service.'],
      stages: [[{ id: d.id, ev: 'psu_out_faulty' }], [{ id: d.id, ev: 'psu_replaced' }], [{ id: d.id, ev: 'return_rack' }]],
      asks: { psu_out_faulty: { q: 'Which spare power supply does Control want?', kind: 'psu', part } },
      judge: (id, e) => id === d.id && e === 'power_off' ? 'Shut the server down: a power supply can be swapped while it runs' : null,
      hints: ['Power supplies are at the back, in the hot aisle. Ask for the rack and U position of every amber light there: there are no name labels at the back.', c.level > 1 ? `Look each position up in the asset register, then check the notices: one of the alarms in ${rack} is already known.` : 'Look the position up in the asset register to get the name.', `It is ${d.hostname}, in ${place(d)}. On the bench, turn it around and pull the supply with the amber light. The spare is ${part}.`],
      facts: { d, i }, learn: ['Two power supplies share the load, so one can be changed with the server running. Pull the wrong one and the server goes off.'],
    };
  },
  fan(c) {
    const groups = Object.entries(c.group(c.free('server'), roleOf)).filter(([k, v]) => ROLE_NAMES[k] && v.length >= 3); if (!groups.length) return null;
    const [role, list] = c.pick(groups), d = c.take(c.pick(list)), i = c.n(d.height_u >= 2 ? 6 : 8), total = c.devs.filter(x => roleOf(x) === role).length;
    const part = c.spares.fan.rows.find(q => q[0] === `${d.height_u}U server`)[1];
    c.decoy((q) => q.server((x) => roleOf(x) === role), (x) => ({ f: { fan: c.n(x.height_u >= 2 ? 6 : 8) }, text: 'Fan fault is known. This server is switched off for good on Friday. Leave it.' }));
    return {
      title: 'A server is overheating', priority: 'P1', from: 'Service desk', targets: [d.id], faults: [[d.id, { fan: i }]],
      ticket: [`The ${ROLE_NAMES[role]} service is slow. One of its ${total} servers is overheating because a fan has stopped.`, 'We do not know which server.', 'Find it and replace the fan. The server must stay on.'],
      stages: [[{ id: d.id, ev: 'fan_out_faulty' }], [{ id: d.id, ev: 'fan_replaced' }], [{ id: d.id, ev: 'lid_closed' }, { id: d.id, ev: 'return_rack' }]],
      asks: { fan_out_faulty: { q: 'Which spare fan does Control want?', kind: 'fan', part } },
      judge: (id, e) => id === d.id && e === 'power_off' ? 'Shut the server down: fans can be swapped while it runs' : null,
      hints: [`Their names all start with atu-${role}. Search the asset register for that, then send the Floor to each one to look for an amber strip.`, `It is ${d.hostname}, in ${place(d)}.`, `On the bench, take the top cover off. The failed fan has an amber light and is not turning. The spare is ${part}. The cover goes back on afterwards.`],
      facts: { d, i }, learn: ['Take out only the fan that has stopped. The others are working harder to cover for it.'],
    };
  },
  memory(c) {
    const d = c.server(); if (!d) return null; const bank = c.n(24), slot = 'DIMM ' + bankSlot(bank), change = `CHG-${1000 + c.n(9000)}`;
    return {
      title: 'Memory errors', priority: 'P3', from: 'System log', targets: [d.id], faults: [[d.id, { dimm: slot }]],
      ticket: [`${d.hostname} is logging memory errors in bank ${bank}.`, `Change ${change} is approved: this server may be shut down for the job.`, 'Reseat that memory module, put everything back, and power the server on again.'],
      stages: [[{ id: d.id, ev: 'power_off' }], [{ id: d.id, ev: 'shroud_off' }], [{ id: d.id, ev: 'dimm', arg: slot }], [{ id: d.id, ev: 'shroud_on' }], [{ id: d.id, ev: 'lid_closed' }, { id: d.id, ev: 'return_rack' }], [{ id: d.id, ev: 'power_on' }]],
      asks: {}, judge: (id, e, a) => id === d.id && e === 'dimm' && a !== slot ? `Reseated ${a}, which is not the one with the errors` : null,
      hints: ['The log gives a bank number, but the board uses slot names. The manual has a table to convert one to the other.', `${d.hostname} is in ${place(d)}. It has to be powered off with its front button before it is opened.`, `Bank ${bank} is slot ${slot}: beside CPU ${slot[5] === 'A' ? '1, on the left' : '2, on the right'}. Order: power off, bench, top cover, air shroud, module, shroud, cover, back in the rack, power on.`],
      facts: { d, slot, change }, learn: ['Memory can only be touched with the server off, and only with an approved change.'],
    };
  },
  ups(c) {
    const d = c.any('ups'); if (!d) return null; const apc = /apc/i.test(d.type), part = c.spares.battery.rows.find(q => q[0] === (apc ? 'UPS: black front, straight slats' : 'UPS: silver front, curved slats'))[1];
    c.decoy((q) => q.any('ups'), () => ({ f: { battery: true }, text: 'Battery alarm is known. A contractor is booked for Thursday. Do not open it.' }), true);
    return {
      title: 'UPS battery alarm', priority: 'P2', from: 'Room sensor', targets: [d.id], faults: [[d.id, { battery: true }]],
      ticket: ['The sound sensor can hear a UPS alarm. A battery has failed its self-test.', 'The sensor cannot tell which UPS it is.', 'Find it and replace the failed battery. Keep the load running.'],
      stages: [[{ id: d.id, ev: 'battery_out_faulty' }], [{ id: d.id, ev: 'battery_replaced' }], [{ id: d.id, ev: 'bezel_on' }, { id: d.id, ev: 'return_rack' }]],
      asks: { battery_out_faulty: { q: 'Which spare battery does Control want?', kind: 'battery', part } }, judge: () => null,
      hints: ['The UPS units are at the bottom of the racks. Ask the Floor to read the name and the display of any that show an alarm.', c.level > 1 ? 'Check each name against the notices before anyone opens it.' : 'The name is on a label on the front.', `It is ${d.hostname}, in ${place(d)}. The spare depends on what the front looks like: this one needs ${part}.`],
      facts: { d }, learn: ['UPS batteries can be changed with the load running, because it is on mains power while you work.'],
    };
  },
  patch(c) {
    const sw = c.any('switch', (d) => c.usedPorts(d).length >= 2 && c.freePorts(d).length >= 3); if (!sw) return null;
    const pp = c.any('patch', (d) => d.rack[0] === sw.rack[0] && c.freePorts(d).length >= 2) || c.any('patch', (d) => c.freePorts(d).length >= 2); if (!pp) { c.used.delete(sw.id); return null; }
    const p = c.pick(c.freePorts(pp)), free = c.shuffle(c.freePorts(sw)), busy = c.shuffle(c.usedPorts(sw));
    // the ports set aside for desks, in order: at least one of them is really in use, so the Floor has to look
    const lead = 1 + c.n(2), list = [...busy.slice(0, lead), free[0], ...(c.n(2) ? [free[1]] : busy.slice(lead, lead + 1))], q = free[0], desk = `G-1${String(p).padStart(2, '0')}`;
    for (const x of list) c.record.notes[`${sw.id}:${x}`] = 'Set aside for desks';
    for (const x of list) { const l = c.net.at(sw.id, x); if (l) c.record.missing.push([sw.id, x]); }
    const key = [`${pp.id}:${p}`, `${sw.id}:${q}`].sort().join('=');
    return {
      title: 'New desk connection', priority: 'P4', from: 'Service desk', net: true, targets: [pp.id, sw.id], faults: [],
      ticket: [`Desk ${desk} needs a network connection. Its wall socket ends at ${pp.hostname}, port ${p}.`, `Run a lead from there to ${sw.hostname}. The ports set aside for desks on that switch are ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}.`, 'Use the first one in that list that is really free. Our records are out of date.'],
      done: [{ op: 'add', a: { id: pp.id, port: p }, b: { id: sw.id, port: q }, colour: OWN_COLOUR, own: true }],
      stages: [[{ id: pp.id, ev: 'plug', arg: p }, { id: sw.id, ev: 'plug', arg: q }], [{ id: sw.id, ev: 'link', arg: key }]], asks: {},
      judge: (id, e, a) => e === 'unplug' ? 'Unplugged a lead that was in use' : e === 'plug' && !((id === pp.id && a === p) || (id === sw.id && a === q)) ? `Used the wrong port (port ${a})` : null,
      hints: [`${pp.hostname} is in ${place(pp)}; ${sw.hostname} is in ${place(sw)}. Their labels are on the left ear, reading upwards.`, `Ask the Floor to check ports ${list.join(', ')} on the switch, in that order, and stop at the first empty one.`, `The first free one is port ${q}. Patch panel port ${p} goes to switch port ${q}.`],
      facts: { pp, p, sw, q, desk }, learn: ['Records drift. Look at the port before you trust the list, and update the record when you are done.'],
    };
  },
  link(c) {
    const ok = (l) => { const s = l.ends.find(e => c.kind(e.id) === 'server'), w = l.ends.find(e => c.kind(e.id) === 'switch'); return s && w && !c.used.has(s.id) && !c.used.has(w.id) ? { s, w } : null; };
    const list = [...c.net.leads].map(ok).filter(Boolean); if (!list.length) return null;
    const { s, w } = c.pick(list), d = c.take(c.byId.get(s.id)), sw = c.take(c.byId.get(w.id)), many = c.net.ofDevice(s.id).length > 1;
    return {
      title: many ? 'A server has lost a link' : 'A server has dropped off the network', priority: many ? 'P3' : 'P1', from: 'Network monitoring', net: true, targets: [sw.id], faults: [],
      ticket: [many ? `${d.hostname} has lost one of its network links. We cannot tell which one.` : `${d.hostname} cannot be reached. The server itself is running.`, 'Somebody was working near the switches this morning.', 'Check the cables at the switch end before anyone touches the server.'],
      ops: [{ op: 'loosen', id: sw.id, port: w.port }], done: [{ op: 'reseat', id: sw.id, port: w.port }],
      stages: [[{ id: sw.id, ev: 'reseat', arg: w.port }]], asks: {},
      judge: (id, e, a) => e === 'unplug' ? 'Unplugged a lead that was in use' : e === 'plug' ? `Plugged a lead into port ${a}, which was not needed` : null,
      hints: [`The Floor cannot see where a cable goes by looking. You can: search the network records for ${d.hostname}.`, `The records say it goes to ${sw.hostname}, port ${w.port}, in ${place(sw)}.`, `Ask if the light beside port ${w.port} is on and if the plug is sticking out. Tapping it pushes it home.`],
      facts: { d, sw, port: w.port }, learn: ['No light on a port with a cable in it nearly always means a plug that is not pushed home.'],
    };
  },
  rogue(c) {
    const sw = c.any('switch', (d) => c.usedPorts(d).length >= 4 && c.freePorts(d).length >= 2); if (!sw) return null;
    const p = c.pick(c.freePorts(sw)), tag = 'rogue', row = (d) => d.rack[0] === sw.rack[0];
    const srv = c.shuffle(c.free('server').filter(row)).find(d => !c.net.at(d.id, 4)), pp = c.shuffle(c.free('patch').filter(d => row(d) && c.freePorts(d).length))[0];
    const to = srv && (c.n(2) || !pp) ? { id: srv.id, port: 4 } : pp ? { id: pp.id, port: c.pick(c.freePorts(pp)) } : null; if (!to) { c.used.delete(sw.id); return null; }
    c.used.add(to.id); const mine = (id, a) => (id === sw.id && a === p) || (id === to.id && a === to.port);
    return {
      title: 'An unrecorded lead', priority: 'P2', from: 'Security check', net: true, targets: [sw.id, to.id], faults: [],
      ticket: [`${sw.hostname} has one more port in use than our records show. Someone has plugged in a lead without permission.`, 'Find which port it is and where the lead goes.', 'Then take the lead out completely. Leave everything else as it is.'],
      ops: [{ op: 'add', a: { id: sw.id, port: p }, b: to, colour: c.n(6), tag }], done: [{ op: 'removeTag', tag }],
      stages: [[{ id: null, ev: 'away', arg: tag }]], asks: {},
      judge: (id, e, a) => e === 'unplug' && !mine(id, a) ? 'Unplugged a lead that was in use' : e === 'plug' ? `Plugged a lead into port ${a}, which was not needed` : null,
      hints: [`${sw.hostname} is in ${place(sw)}. Open it in the network records to see the ports that should be in use.`, 'Ask the Floor to read out every port with a lead in it, left to right, one row at a time. The one you do not have is the stranger.', `It is port ${p}. Tap it once to trace it, tap again to unplug it, then put the lead away.`],
      facts: { sw, port: p, to }, learn: ['Compare what is there with what is recorded before you pull anything: a lead you do not recognise may still be keeping something running.'],
    };
  },
};
export const JOB_TYPES = Object.keys(JOBS);
const NETWORK = ['patch', 'link', 'rogue'], HARDWARE = ['disk', 'psu', 'fan', 'memory', 'ups'];

// ---------------------------------------------------------------- what a shift is made from
// `infos` is the room's device list, already named (kinds.js, nameDevices)
function world(seed, infos, level) {
  const r = rng(hash(seed)), n = (k) => Math.floor(r() * k), pick = (a) => a[n(a.length)];
  const shuffle = (a) => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = n(i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const devs = [...infos].filter(d => d.u_bottom != null).sort((a, b) => a.id.localeCompare(b.id)), byId = new Map(devs.map(d => [d.id, d])), kind = (id) => classify(byId.get(id).type)?.kind;

  // spare part numbers change with every code, so nobody can learn them off
  const nums = shuffle(Array.from({ length: 80 }, (_, i) => 201 + i * 9)); let k = 0; const part = (p) => `${p}-${nums[k++]}`;
  const looks = [...new Set(devs.filter(d => kind(d.id) === 'server').map(d => `Server: ${LOOK[classify(d.type).style]}, ${d.height_u}U`))].sort();
  const spares = {
    disk: { title: 'Disks', by: 'Where the disk sits', rows: ['2U server, top row', '2U server, middle row', '2U server, bottom row', '1U server, left half', '1U server, right half'].map(t => [t, part('D')]) },
    psu: { title: 'Power supplies', by: 'What the front of the server looks like', rows: [...looks, 'Blade enclosure', 'Network switch'].map(t => [t, part('P')]) },
    fan: { title: 'Fans', by: 'Height of the server', rows: ['1U server', '2U server', 'Blade enclosure', 'Network switch'].map(t => [t, part('F')]) },
    battery: { title: 'UPS batteries', by: 'What the front looks like', rows: ['UPS: silver front, curved slats', 'UPS: black front, straight slats', 'Battery pack, 4U', 'Desktop UPS'].map(t => [t, part('B')]) },
  };

  const net = createNet(devs), used = new Set(), known = [], decoys = [], record = { notes: {}, missing: [] };
  const free = (kd) => devs.filter(d => kind(d.id) === kd && !used.has(d.id)), take = (d) => { if (d) used.add(d.id); return d; };
  const c = {
    r, n, pick, shuffle, devs, byId, kind, net, used, spares, record, level: level.id, free, take,
    server: (f = () => true) => { const a = free('server').filter(f); return a.length ? take(pick(a)) : null; },
    any: (kd, f = () => true) => { const a = free(kd).filter(f); return a.length ? take(pick(a)) : null; },
    group: (a, f) => a.reduce((o, d) => { (o[f(d)] ??= []).push(d); return o; }, {}),
    usedPorts: (d) => { const o = []; for (let p = 1; p <= portCount(d); p++) if (net.at(d.id, p)) o.push(p); return o; },
    freePorts: (d) => { const o = []; for (let p = 1; p <= portCount(d); p++) if (!net.at(d.id, p)) o.push(p); return o; },
    // an alarm that is not part of the job; Control has a notice about it. Some jobs only work as a puzzle with one
    decoy(find, what, always = false) { if (level.id === 1 || (!always && level.id === 2 && r() < 0.4)) return; const d = find(c); if (!d) return; const w = what(d); decoys.push([d.id, w.f]); known.push({ id: d.id, host: d.hostname, text: w.text }); },
  };
  return { c, r, n, pick, shuffle, devs, byId, kind, spares, net, used, known, decoys, record };
}

// ---------------------------------------------------------------- one shift for Control Room and Floor
// `room` is the room's path, so the same code gives different shifts in different rooms
export function makeMission(code, infos, room) {
  const level = levelOf(code), { c, n, shuffle, devs, byId, spares, net, known, decoys, record } = world(code + '|' + room, infos, level);

  // choose the jobs: always some network and some hardware, each kind at most once
  const want = level.id === 1 ? [...shuffle(['patch', 'link']).slice(0, 1), ...shuffle(['disk', 'ups', 'psu']).slice(0, 2)]
    : level.id === 2 ? [...shuffle(NETWORK).slice(0, 1 + n(2)), ...shuffle(HARDWARE)] : [...shuffle(NETWORK).slice(0, 2), ...shuffle(HARDWARE)];
  const spare = shuffle([...NETWORK, ...HARDWARE]).filter(t => !want.includes(t)), picks = [...want.slice(0, level.jobs)];
  const jobs = [];
  for (const type of shuffle(picks).concat(want.slice(level.jobs), spare)) {        // the extras only step in if a room can't offer something
    if (jobs.length >= level.jobs) break;
    const j = JOBS[type](c); if (!j) continue;
    applyOps(net, j.ops); applyOps(net, j.done);                                    // later jobs see the room as this one leaves it
    jobs.push({ n: jobs.length + 1, type, ops: [], done: [], ...j });
  }

  // numbers read aloud: a permit per job, and a completion code for each count of mistakes
  const seen = new Set(), num = (lo, hi) => { let v; do v = lo + n(hi - lo); while (seen.has(v)); seen.add(v); return String(v); };
  for (const j of jobs) {
    j.permit = num(100, 1000); j.codes = Array.from({ length: 10 }, () => num(1000, 10000)); j.fail = num(1000, 10000);
    for (const a of Object.values(j.asks)) { const all = spares[a.kind].rows.map(q => q[1]); a.options = shuffle([a.part, ...shuffle(all.filter(x => x !== a.part)).slice(0, 3)]); }
  }
  // what the records say while job i is open (0-based): right about everything except what the jobs are about
  function records(i) {
    const rec = createNet(devs); for (let q = 0; q < i; q++) { applyOps(rec, jobs[q].ops); applyOps(rec, jobs[q].done); }
    for (const [id, p] of record.missing) { const q = rec.at(id, p); if (q && !q.lead.own) rec.remove(q.lead); }
    return { net: rec, notes: record.notes };
  }
  return { code, room, level, jobs, known, decoys, spares, devs, byId, records };
}

// ---------------------------------------------------------------- jobs for the other games
// makes the jobs named in `types`, in that order, each on devices of its own; all of them may be open at once
export function makeJobs(seed, infos, types) {
  const w = world(seed, infos, { id: 1 }), jobs = [];
  for (const type of types) { const j = JOBS[type](w.c); if (j) { applyOps(w.net, j.ops); jobs.push({ type, ops: [], done: [], ...j }); } }
  return { ...w, jobs };
}
