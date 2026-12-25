// Sabotage, the part without screens: what can be broken in a room, what it costs, what people notice, when it counts as
// put right, the 12-digit room codes, and what Ray the rabbit gets up to. The game itself is in sabotage.js.
//
// An option is one fault on one device. Which disk, fan or port it is follows from the device, so an option can be named
// by its place in the list, and a room code only has to say which options were chosen.
import { classify, serviceOf } from './kinds.js';
import { createNet, portCount } from './net.js';
import { REPAIR } from './jobs.js';
import { bankSlot, hash, rng } from './duo.js';

export const BUDGET = 10, MOST = 5;                                       // points to spend, and faults at most
const KINDS = {                                                           // what each fault costs, and how the menu describes it
  off: [1, 'Switch it off', 'Every light on it goes out.'],
  loose: [2, 'Loosen a plug', 'It stays in the port, but the light beside it goes out.'],
  psu: [2, 'Kill a power supply', 'Nobody notices. The only sign is at the back.'],
  ups: [2, 'Fail its battery', 'It starts to beep, and its display says so.'],
  disk: [3, 'Fail a disk', 'Nobody notices yet. The amber light is behind the front cover.'],
  fan: [3, 'Stop a fan', 'It overheats and gets slow. The fan is under the top cover.'],
  missing: [3, 'Take out a lead', 'Somebody loses their connection, and there is only an empty port to see.'],
  rogue: [3, 'Plug in a stray lead', 'It looks like any other lead. Only the records give it away.'],
  swap: [4, 'Swap two leads', 'Both lights stay on. Two people get each other’s connection.'],
  memory: [4, 'Loosen a memory module', 'It keeps crashing. Only its log says which module.'],
};
const TYPES = Object.keys(KINDS);

export const RAY = {
  1: { id: 1, name: 'A nibble', blurb: 'Three faults, all of them easy to see.', points: 6, most: 3, types: ['off', 'loose', 'psu', 'ups', 'disk', 'fan'] },
  2: { id: 2, name: 'A good chew', blurb: 'Three or four faults. He may have been at the leads, too.', points: 10, most: 4, types: TYPES },
  3: { id: 3, name: 'Full rampage', blurb: 'Up to five faults, and some you can only find in the records.', points: 16, most: 5, types: TYPES.filter(t => t !== 'off') },
};

const low = (t) => t[0].toLowerCase() + t.slice(1), pad = (p) => String(p).padStart(2, '0');

export function makeMischief(infos, room) {
  const devs = infos.filter(d => d.u_bottom != null).sort((a, b) => a.id.localeCompare(b.id)), byId = new Map(devs.map(d => [d.id, d])), kind = (id) => classify(byId.get(id).type)?.kind;
  const base = createNet(devs), panels = devs.filter(d => kind(d.id) === 'patch');              // base: the records
  const used = (id) => { const o = []; for (let p = 1; p <= portCount(byId.get(id)); p++) if (base.at(id, p)) o.push(p); return o; };
  const free = (id) => { const o = []; for (let p = 1; p <= portCount(byId.get(id)); p++) if (!base.at(id, p)) o.push(p); return o; };
  // every patch panel port is the wall socket of a desk
  const floor = (id) => 'GABCDEFHJKLMNPQR'[panels.findIndex(d => d.id === id) % 16] + '-1', desk = (id, p) => floor(id) + pad(p);
  // whose connection a lead is, in words a user would use
  const owner = (id, p) => { const e = [{ id, port: p }, base.far(id, p)].find(q => kind(q.id) !== 'switch'); return kind(e.id) === 'patch' ? `desk ${desk(e.id, e.port)}` : low(serviceOf(byId.get(e.id))[0]); };
  const portText = (e) => `${byId.get(e.id).hostname} ${kind(e.id) === 'server' ? 'network ' : ''}port ${e.port}`;
  const ends = (id, p) => [`${id}:${p}`, `${base.far(id, p).id}:${base.far(id, p).port}`];

  function build(type, d) {
    const k = kind(d.id), id = d.id, n = (m) => hash(`${room}|${type}|${id}`) % m, ports = k === 'switch' || k === 'patch' ? used(id) : [], two = d.height_u >= 2;
    const [S, , many] = k === 'server' ? serviceOf(d) : [''], is = many ? 'are' : 'is', s = many ? '' : 's', row = `row ${d.rack[0]}`;
    if (['off', 'psu', 'disk', 'fan', 'memory'].includes(type)) {
      if (k !== 'server') return null; const hw = { touch: ['hw:' + id], side: type === 'psu' ? 'back' : 'front' };
      if (type === 'off') return { ...hw, ...REPAIR.off(id), what: 'it has been switched off', notice: `${S} ${is} gone completely.`, log: 'No answer: the server is off.', learn: 'A server with no lights at all is off, not broken. Check why before you press the button.' };
      if (type === 'psu') { const i = n(2); return { ...hw, ...REPAIR.psu(id), faults: { psu: i }, what: `power supply ${i + 1} is dead`, notice: `There is an orange light at the back of ${row}. Is that normal?`, log: `Power supply ${i + 1}: no output.`, learn: 'The second power supply hides the fault, so somebody has to look at the back.' }; }
      if (type === 'disk') { const i = n(two ? 12 : 4); return { ...hw, ...REPAIR.disk(id), faults: { drive: i }, what: `disk ${i} has failed`, notice: `${S} still work${s}, but a machine in ${row} has an orange light on it.`, log: `Disk ${i}: failed. The data has no protection left.`, learn: 'One failed disk does no harm. The second one loses the data.' }; }
      if (type === 'fan') { const i = n(two ? 6 : 8); return { ...hw, ...REPAIR.fan(id), faults: { fan: i }, what: `fan ${i + 1} has stopped`, notice: `${S} ${is} slow, and getting slower.`, log: `Fan ${i + 1}: 0 RPM. Temperature rising.`, learn: 'A server slows itself down when it gets too hot.' }; }
      const slot = 'DIMM ' + bankSlot(n(24)); return { ...hw, ...REPAIR.memory(id, slot), faults: { dimm: slot }, what: `memory module ${slot} is loose`, notice: `${S} keep${s} crashing and coming back.`, log: `${slot}: too many memory errors. Shutdown approved.`, learn: 'When no light explains it, read the log.' };
    }
    if (type === 'ups') return k === 'ups' ? { touch: ['hw:' + id], side: 'front', ...REPAIR.ups(id), faults: { battery: true }, what: 'its battery has failed', notice: 'Something in the server room is beeping.', log: 'Battery: self-test failed.', learn: 'A UPS with a dead battery does nothing at all until the power goes.' } : null;
    if (type === 'loose') {
      if (ports.length < 2) return null; const p = ports[n(ports.length)], who = owner(id, p);
      return { side: 'cable', touch: ends(id, p), what: `the plug in port ${p} is loose`, notice: /^desk/.test(who) ? `The network at ${who} is dead.` : `Nobody can reach ${who}.`,
        ops: (net) => net.loosen(id, p), fixed: (net) => net.same(base, id, p), learn: 'A lead has two ends. If the light is out and this plug is tight, look at the other one.' };
    }
    if (k !== 'switch' || ports.length < 4) return null;
    if (type === 'missing') {
      const list = ports.filter(q => kind(base.far(id, q).id) === 'patch'); if (!list.length) return null;                      // both ends have to be within reach to put a new one in
      const p = list[n(list.length)], who = owner(id, p);
      return { side: 'cable', touch: ends(id, p), what: `the lead between port ${p} and ${portText(base.far(id, p))} is missing`, notice: /^desk/.test(who) ? `The network at ${who} is dead.` : `Nobody can reach ${who}.`,
        ops: (net) => { const q = net.at(id, p); if (q) net.remove(q.lead); }, fixed: (net) => net.same(base, id, p), learn: 'An empty port doesn’t complain. The records are the only way to know that something should be there.' };
    }
    if (type === 'swap') {
      const p = ports[n(ports.length)], a = base.far(id, p), other = ports.filter(q => base.far(id, q).id !== a.id), q = (other.length ? other : ports.filter(x => x !== p))[hash(`${room}|with|${id}`) % (other.length || ports.length - 1)];
      return { side: 'cable', touch: [...ends(id, p), ...ends(id, q)], what: `the leads in ports ${Math.min(p, q)} and ${Math.max(p, q)} are swapped`, notice: `Something is crossed: ${owner(id, p)} gets what is meant for ${owner(id, q)}.`,
        ops: (net) => net.swap(id, p, q), fixed: (net) => net.same(base, id, p) && net.same(base, id, q), learn: 'Both lights are on, so nothing looks wrong. Trace the lead and compare it with the records.' };
    }
    // rogue: a stray lead to a patch panel or a server in the same row
    const open = free(id); if (!open.length) return null; const p = open[n(open.length)], tag = 'stray:' + id;
    const pool = [...devs.filter(x => kind(x.id) === 'server' && x.rack[0] === d.rack[0]).map(x => ({ id: x.id, port: 4 })), ...panels.filter(x => x.rack[0] === d.rack[0]).flatMap(x => free(x.id).map(q => ({ id: x.id, port: q })))];
    if (!pool.length) return null; const to = pool[hash(`${room}|to|${id}`) % pool.length];
    return { side: 'cable', touch: [`${id}:${p}`, `${to.id}:${to.port}`], what: `there is a stray lead from port ${p} to ${portText(to)}`, notice: `A stranger was plugging a cable in, somewhere in ${row}.`,
      ops: (net) => net.add({ id, port: p }, to, n(6), false, tag), fixed: (net) => ![...net.leads].some(l => l.tag === tag), learn: 'Compare what is there with the records before you pull anything.' };
  }

  const options = []; for (const type of TYPES) for (const d of devs) { const o = build(type, d); if (o) options.push({ n: options.length, type, id: d.id, cost: KINDS[type][0], label: KINDS[type][1], effect: KINDS[type][2], ...o }); }
  const clash = (o, list) => list.some(q => q === o || q.touch.some(t => o.touch.includes(t))), cost = (list) => list.reduce((s, o) => s + o.cost, 0);

  // ---- room codes: a number for every possible choice of up to MOST options, with check digits, stirred so they look alike
  const N = options.length, choose = (n, k) => { let r = 1n; for (let i = 0n; i < BigInt(k); i++) r = r * (BigInt(n) - i) / (i + 1n); return r; };
  const before = (k) => { let t = 0n; for (let j = 1; j < k; j++) t += choose(N, j); return t; }, total = before(MOST + 1);
  let groups = 3; while (10n ** BigInt(groups * 4) / total < 20n) groups++;
  const M = 10n ** BigInt(groups * 4), check = M / total, STIR = 736877953n, PLUS = 48213907n;
  const inverse = (() => { let [a, b, x, y] = [STIR % M, M, 1n, 0n]; while (b) { const q = a / b; [a, b] = [b, a % b]; [x, y] = [y, x - q * y]; } return ((x % M) + M) % M; })();
  const mark = (v) => BigInt(hash(room + '|' + v)) % check;
  function encode(list) {
    const c = list.map(o => o.n).sort((a, b) => a - b); let v = before(c.length); c.forEach((q, i) => { v += choose(q, i + 1); });
    return String(((v * check + mark(v)) * STIR + PLUS) % M).padStart(groups * 4, '0');
  }
  function decode(code) {
    if (!/^\d+$/.test(code) || code.length !== groups * 4) return null; const u = (((BigInt(code) - PLUS) % M + M) % M) * inverse % M, v = u / check; if (v >= total || u % check !== mark(v)) return null;
    let k = 1; while (v >= before(k + 1)) k++; let r = v - before(k); const c = [];
    for (let i = k; i >= 1; i--) { let lo = i - 1, hi = N - 1; while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (choose(m, i) <= r) lo = m; else hi = m - 1; } c.unshift(lo); r -= choose(lo, i); }
    const list = c.map(i => options[i]); return list.some((o, i) => clash(o, list.slice(0, i))) || cost(list) > BUDGET ? null : list;
  }

  // ---- Ray's choice for a 4-digit number: nearly all of his points, no more than two of a kind
  function ray(code, level) {
    const L = RAY[level]; let best = [];
    for (let go = 0; go < 30; go++) {
      const r = rng(hash(`ray|${code}|${room}|${go}`)), pick = (a) => a[Math.floor(r() * a.length)], out = [], seen = {};
      for (let i = 0; i < 80 && out.length < L.most; i++) { const t = pick(L.types), o = pick(options.filter(q => q.type === t)); if (!o || (seen[t] || 0) >= (t === 'off' || L.id === 1 ? 1 : 2) || cost(out) + o.cost > L.points || clash(o, out) || out.some(q => q.id === o.id)) continue; seen[t] = (seen[t] || 0) + 1; out.push(o); }
      if (cost(out) > cost(best)) best = out; if (cost(out) >= L.points - 1 && out.some(o => o.ops) && out.some(o => o.faults)) return out;
    }
    return best;
  }
  // ---- a ticket from somebody who has no idea what a server is
  function ticket(list, seed, byRay) {
    const r = rng(hash(`ticket|${seed}`)), pick = (a) => a[Math.floor(r() * a.length)], mixed = list.map(o => [r(), o.notice]).sort((a, b) => a[0] - b[0]).map(q => q[1]);
    const said = mixed.filter((t, i) => mixed.indexOf(t) === i), hi = pick(['Hello IT.', 'URGENT!!!', 'Hi, is this the right form?', 'To whoever looks after the computers:']);
    const bye = byRay ? pick(['Also, has anybody lost a rabbit?', 'P.S. Who keeps leaving carrots in the printer?', 'Also, something small and brown ran past me on the stairs.']) : pick(['I have already restarted my laptop. Twice.', 'I have a meeting at two. Please hurry.', 'My colleague says it is the cloud. Is it the cloud?']);
    return [hi, ...said, bye].join(' ');
  }

  return { options, base, groups, encode, decode, clash, cost, ray, ticket, forDevice: (id) => options.filter(o => o.id === id), portText, desks: panels.map(d => ({ d, from: desk(d.id, 1), to: desk(d.id, portCount(d)) })), desk: (id, p) => kind(id) === 'patch' ? desk(id, p) : null, used, kind };
}
