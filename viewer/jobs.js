// Watches the player's work in the room and marks it against one or more open jobs (made by duo.js).
// Used by every game: the Floor has one job open at a time, On Call and Sabotage have several.
//   job: { targets: [device id…], stages: [[{ id, ev, arg }…]…], judge(id, ev, arg), net }
// A stage is a set of things to do in any order; stages are done in turn. `net` marks patching jobs.

// The steps of each hardware repair, and what would be wrong to do on the way. `arg` is the memory slot.
const hot = (part) => (id) => (i, e) => i === id && e === 'power_off' ? `Shut the server down: ${part} can be swapped while it runs` : null;
export const REPAIR = {
  disk: (id) => ({ stages: [[{ id, ev: 'drive_out_faulty' }], [{ id, ev: 'drive_replaced' }], [{ id, ev: 'bezel_on' }, { id, ev: 'return_rack' }]], judge: hot('disks')(id) }),
  psu: (id) => ({ stages: [[{ id, ev: 'psu_out_faulty' }], [{ id, ev: 'psu_replaced' }], [{ id, ev: 'return_rack' }]], judge: hot('a power supply')(id) }),
  fan: (id) => ({ stages: [[{ id, ev: 'fan_out_faulty' }], [{ id, ev: 'fan_replaced' }], [{ id, ev: 'lid_closed' }, { id, ev: 'return_rack' }]], judge: hot('fans')(id) }),
  memory: (id, slot) => ({
    stages: [[{ id, ev: 'power_off' }], [{ id, ev: 'shroud_off' }], [{ id, ev: 'dimm', arg: slot }], [{ id, ev: 'shroud_on' }], [{ id, ev: 'lid_closed' }, { id, ev: 'return_rack' }], [{ id, ev: 'power_on' }]],
    judge: (i, e, a) => i === id && e === 'dimm' && a !== slot ? `Reseated ${a}, which is not the one with the errors` : null,
  }),
  ups: (id) => ({ stages: [[{ id, ev: 'battery_out_faulty' }], [{ id, ev: 'battery_replaced' }], [{ id, ev: 'bezel_on' }, { id, ev: 'return_rack' }]], judge: () => null }),
  off: (id) => ({ stages: [[{ id, ev: 'power_on' }]], judge: () => null }),
};

const INVASIVE = ['drive_out', 'drive_out_faulty', 'psu_out', 'psu_out_faulty', 'lid_open', 'bezel_off', 'battery_out', 'battery_out_faulty', 'fan_out', 'fan_out_faulty', 'shroud_off'];

export function createRunner({ onMistake, onStage = () => {}, onDone, onFail, name }) {
  const open = new Set();
  const start = (job) => { const r = { job, stage: 0, did: new Set(), mistakes: [], seen: new Set() }; open.add(r); return r; };
  const forDevice = (id) => [...open].find(r => r.job.targets.includes(id)) || null;
  function mistake(r, text) { const q = r || [...open][0]; if (q) { if (q.seen.has(text)) return; q.seen.add(text); q.mistakes.push(text); } onMistake(q, text); }

  function event(id, ev, arg) {
    const own = forDevice(id);
    if (ev === 'critical') { onFail(own, arg, id); if (own) open.delete(own); return; }
    if (ev === 'power_off' && !own) { onFail(null, `${name(id)} was switched off. It was not part of the job, so that is an unplanned outage.`, id); return; }
    if (ev === 'mistake') { mistake(own, arg); return; }
    if (!own && INVASIVE.includes(ev)) mistake(null, `Worked on the wrong device (${name(id)})`);
    if (ev === 'plug' || ev === 'unplug') {
      // with several patching jobs open, a port is only wrong if none of them asked for it
      const net = [...open].filter(r => r.job.net), said = net.map(r => r.job.judge(id, ev, arg));
      if (net.length ? said.every(Boolean) : ev === 'unplug') mistake(net[0] || null, said[0] || 'Unplugged a lead that was in use');
    } else if (own) { const m = own.job.judge(id, ev, arg); if (m) mistake(own, m); }
    for (const r of [...open]) {
      const s = r.job.stages[r.stage]; if (!s) continue;
      s.forEach((q, i) => { if ((q.id == null || q.id === id) && q.ev === ev && (q.arg == null || q.arg === arg)) r.did.add(r.stage + ':' + i); });
      const was = r.stage; while (r.stage < r.job.stages.length && r.job.stages[r.stage].every((_, i) => r.did.has(r.stage + ':' + i))) r.stage++;
      if (r.stage === was) continue;
      if (r.stage >= r.job.stages.length) { open.delete(r); onDone(r); } else onStage(r);
    }
  }
  return { start, event, mistake, forDevice, open: () => [...open], stop: (r) => open.delete(r), clear: () => open.clear() };
}
