// The room's patching: which port is connected to which. Shared with the Control Room page, so no three.js here;
// the path each lead takes through the racks is in patching.js.
// A lead has two ends. An end is { id: device id, port: number, loose?: true } or null while it is in your hand.
// Ports on patch panels and switches read their plugs and link lights from here (viewer/equipment.js, portPanel);
// viewer/cables.js draws the leads and handles tapping, tracing and unplugging them.
import { classify } from './kinds.js';

const COLOURS = [0x3b82f6, 0xeab308, 0xef4444, 0x22c55e, 0xd946ef, 0xe5e7eb];
export const OWN_COLOUR = 0xa3e635;           // leads you add yourself: lime, so they stand out from the existing ones
const LENGTHS = [0.5, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30];   // patch leads you can actually buy (m)

const kindOf = (d) => classify(d.type)?.kind;
export const portCount = (d) => { const c = classify(d.type); return c?.kind === 'switch' ? c.ports : c?.kind === 'patch' ? 24 : c?.kind === 'server' ? 4 : 0; };
// what a port is called on the labels: servers have network ports at the rear
export const portName = (d, p) => kindOf(d) === 'server' ? `network port ${p}` : `port ${p}`;

export function createNet(list) {
  const devs = [...list].sort((a, b) => a.id.localeCompare(b.id));     // the same patching whatever order the list comes in
  const byId = new Map(devs.map(d => [d.id, d]));
  const at = new Map();                       // "id:port" -> { lead, i }
  const leads = new Set(), listeners = new Set();
  let seq = 0;
  const key = (id, port) => id + ':' + port;
  const changed = (...ids) => { for (const f of listeners) f(new Set(ids)); };
  function make(a, b, colour, own = false, tag = null) {
    const lead = { n: ++seq, ends: [a && { ...a }, b && { ...b }], colour, own, tag };
    leads.add(lead); lead.ends.forEach((e, i) => { if (e) at.set(key(e.id, e.port), { lead, i }); });
    return lead;
  }
  function removeQuiet(lead) { for (const e of lead.ends) if (e) at.delete(key(e.id, e.port)); leads.delete(lead); return lead.ends.filter(Boolean).map(e => e.id); }

  // The starting point, the same every time: about half the ports in use. Switch ports go in turn to a patch panel
  // port and to a server, taking the nearest free one (same rack, then along the row).
  function baseline() {
    leads.clear(); at.clear(); seq = 0;
    const rackNo = (d) => +d.rack.slice(1), far = (a, b) => (a.rack[0] === b.rack[0] ? 0 : 100) + Math.abs(rackNo(a) - rackNo(b)) + Math.abs(a.u_bottom - b.u_bottom) / 100;
    const used = (d, share) => { let s = d.u_bottom * 31 + d.rack.charCodeAt(1) * 7 + d.rack.charCodeAt(0); const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280); const o = []; for (let p = 1; p <= portCount(d); p++) if (r() < share) o.push(p); return o; };
    const panels = devs.filter(d => kindOf(d) === 'patch').map(d => ({ d, free: used(d, 0.5) }));
    const servers = devs.filter(d => kindOf(d) === 'server').map(d => ({ d, free: [1, 2] }));
    const take = (pool, d, spread) => { const c = pool.filter(q => q.free.length && q.d.rack[0] === d.rack[0]).sort((a, b) => spread ? b.free.length - a.free.length : far(a.d, d) - far(b.d, d))[0]; return c ? { id: c.d.id, port: c.free.shift() } : null; };
    // one lead per switch per round, so every switch gets its share; now and then one goes to the emptiest panel in the row
    const switches = devs.filter(d => kindOf(d) === 'switch').map(d => ({ d, ports: used(d, portCount(d) > 24 ? 0.32 : 0.5) }));
    for (let j = 0; j < 48; j++) switches.forEach(({ d, ports }, k) => {
      const p = ports[j]; if (!p) return;
      const b = j % 3 === 2 ? take(servers, d) || take(panels, d) : take(panels, d, j % 4 === 3) || take(servers, d);
      if (b) make({ id: d.id, port: p }, b, COLOURS[(k + (kindOf(byId.get(b.id)) === 'server' ? 3 : 0) + (j % 7 === 6 ? 1 : 0)) % COLOURS.length]);
    });
  }
  baseline();

  const net = {
    leads, byId,
    on(f) { listeners.add(f); },
    at: (id, port) => at.get(key(id, port)) || null,
    // a link is up when both ends are plugged in and neither is loose
    up(id, port) { const q = net.at(id, port); return !!q && q.lead.ends.every(e => e && !e.loose); },
    ofDevice: (id) => [...leads].filter(l => l.ends.some(e => e?.id === id)),
    held: () => [...leads].find(l => l.ends.some(e => !e)) || null,
    reset() { baseline(); changed(...byId.keys()); },
    // scenario set-up: make ports free, or leave one with a plug that isn't pushed home
    free(id, ports) { const ids = [id]; for (const p of ports) { const q = net.at(id, p); if (q) ids.push(...removeQuiet(q.lead)); } changed(...ids); },
    loosen(id, port) {
      let q = net.at(id, port);
      if (!q) {
        const d = byId.get(id), s = devs.find(x => kindOf(x) === 'server' && x.rack[0] === d.rack[0] && [3, 4, 1, 2].some(p => !net.at(x.id, p)));
        if (!s) return; make({ id, port }, { id: s.id, port: [3, 4, 1, 2].find(p => !net.at(s.id, p)) }, COLOURS[0]); q = net.at(id, port);
      }
      q.lead.ends[q.i].loose = true; changed(id);
    },
    reseat(id, port) { const q = net.at(id, port); if (q) { delete q.lead.ends[q.i].loose; changed(id); } },
    start(id, port) { const l = make({ id, port }, null, OWN_COLOUR, true); changed(id); return l; },
    plug(lead, id, port) { const i = lead.ends.findIndex(e => !e); lead.ends[i] = { id, port }; at.set(key(id, port), { lead, i }); changed(id, ...lead.ends.map(e => e.id)); },
    unplug(id, port) { const q = net.at(id, port); if (!q) return null; q.lead.was = { id, port }; q.lead.ends[q.i] = null; at.delete(key(id, port)); changed(id, ...q.lead.ends.filter(Boolean).map(e => e.id)); return q.lead; },
    remove(lead) { changed(...removeQuiet(lead)); },
    // the other end of the lead in a port
    far(id, port) { const q = net.at(id, port); return q ? q.lead.ends[1 - q.i] : null; },
    // put two plugs of one device in each other's ports
    swap(id, p, q) { const a = net.at(id, p), b = net.at(id, q); if (!a || !b || a.lead === b.lead) return; a.lead.ends[a.i] = { id, port: q }; b.lead.ends[b.i] = { id, port: p }; at.set(key(id, q), a); at.set(key(id, p), b); changed(id); },
    // is a port as it is in another set of connections (the records)? A plug that isn't pushed home is not
    same(base, id, port) { const x = net.far(id, port), y = base.far(id, port), a = net.at(id, port); if (!a || !y) return !a && !y; return !!x && x.id === y.id && x.port === y.port && !x.loose && !a.lead.ends[a.i].loose; },
    differs(base) { const out = new Map(); for (const n of [net, base]) for (const l of n.leads) for (const e of l.ends) if (e && !net.same(base, e.id, e.port)) out.set(key(e.id, e.port), { id: e.id, port: e.port }); return [...out.values()]; },
    // put a lead in directly (a tag lets it be found again)
    add(a, b, colour, own, tag) { for (const e of [a, b]) { const q = net.at(e.id, e.port); if (q) removeQuiet(q.lead); } const l = make(a, b, typeof colour === 'number' && colour < COLOURS.length ? COLOURS[colour] : colour, own, tag); changed(a.id, b.id); return l; },
    removeTag(tag) { for (const l of [...leads]) if (l.tag === tag) net.remove(l); },
    label(e) { const d = byId.get(e.id); return `${d.hostname || d.type} ${portName(d, e.port)}`; },
  };
  return net;
}
export const linkKey = (lead) => lead.ends.map(e => `${e.id}:${e.port}`).sort().join('=');
export const leadSize = (m) => LENGTHS.find(l => l >= m) || Math.ceil(m);
