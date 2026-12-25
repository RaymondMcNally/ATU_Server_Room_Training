// Control Room and Floor, the room side (?game=floor). The player here sees the room but never the ticket: a game code
// sets the shift up, a permit number starts each job, and a completion code goes back to Control (see duo.js).
import { makeMission, isCode, applyOps } from './duo.js';
import { createRunner } from './jobs.js';
import { clock } from './gameui.js';

export function initFloor(ctx) {
  const { ui, infos, room, toast } = ctx, name = (id) => infos.find(d => d.id === id)?.hostname || 'a device';
  let M = null, at = -1, run = null, t0 = 0, asking = null, reports = [], over = false;

  const runner = createRunner({
    name,
    onMistake(_, text) { toast('Mistake: ' + text); draw(); },
    onStage() { draw(); },
    onDone(r) { finish(r, false); },
    onFail(r, why) { const q = r || run; runner.clear(); if (q) finish(q, true, why); },
  });

  // ---- screens
  const HOW = ['You can see the room. Your partner in the Control Room has the tickets, the records and the manual, but cannot see what you see. Talk to each other: that is the whole game.',
    'Control reads out a permit number to start each job. Say what you see, read labels aloud, and check before you touch anything.',
    'When a job is done you get a completion code. Read it to Control to close the ticket.'];
  function askCode() {
    M = null; at = -1; run = null; over = false; reports = []; runner.clear(); ui.bar(null);
    ui.card({ title: 'You are on the Floor', text: [...HOW.slice(0, 1), 'Ask Control for the game code.'], keypad: { len: 4, label: 'Game code', go: openShift }, note: `Room: ${room.name}. Control must choose the same room.`, vrNote: true });
  }
  function openShift(code) {
    if (!isCode(code)) return 'Game codes run from 1000 to 9999. Try again';
    M = makeMission(code, infos, room.path); t0 = performance.now(); at = -1; reports = [];
    ctx.setRoom(new Map(M.decoys)); ctx.view('over'); askPermit(true);
  }
  function askPermit(first) {
    ui.card({ title: first ? `Shift ${M.code}: ${M.level.name}` : 'Next job', text: [first ? `${M.jobs.length} jobs. Tell Control you are ready, and ask for the first permit number.` : 'Ask Control for the next permit number.'], keypad: { len: 3, label: 'Permit number', go: openPermit },
      buttons: [{ label: 'Look round the room', fn: () => { } }] });
    draw();
  }
  function openPermit(p) {
    const i = M.jobs.findIndex((j, k) => j.permit === p && k > at); if (i < 0) return 'No job has that permit. Ask Control to read it again';
    at = i; const job = M.jobs[i], faults = new Map(M.decoys); for (const [id, f] of job.faults) faults.set(id, { ...(faults.get(id) || {}), ...f });
    // the patching starts as the earlier jobs left it, even if one of them was skipped
    ctx.setRoom(faults, (net) => { for (let q = 0; q < i; q++) { applyOps(net, M.jobs[q].ops); applyOps(net, M.jobs[q].done); } applyOps(net, job.ops); });
    runner.clear(); run = runner.start(job); asking = null; ui.card(null); toast(`Permit ${p} accepted. Ask Control what the job is`); draw();
  }
  function finish(r, bad, why) {
    const job = r.job, n = Math.min(9, r.mistakes.length), code = bad ? job.fail : job.codes[n], last = at === M.jobs.length - 1;
    reports.push({ job, bad, why, mistakes: r.mistakes.slice() }); run = null; asking = null;
    const next = { label: last ? 'Finish the shift' : 'Next job', primary: true, fn: () => last ? debrief() : askPermit(false) };
    setTimeout(() => ui.card(bad
      ? { title: 'Major incident', tone: 'bad', text: [why, 'Tell Control what happened, then read out this code.'], big: code, buttons: [next] }
      : { title: 'Job done', tone: 'good', text: ['Read this completion code to Control.'], big: code, buttons: [next] }), bad ? 500 : 900);
    draw();
  }
  function debrief() {
    over = true; ctx.setRoom(new Map());
    ui.card({ title: 'End of the shift', wide: true, text: ['Control has the time and the score. This is what happened on the Floor.'],
      list: reports.map(q => ({ mark: q.bad ? '✕' : q.mistakes.length ? String(q.mistakes.length) : '✓', tone: q.bad ? 'no' : q.mistakes.length ? '' : 'ok', head: `${q.job.n}. ${q.job.title}`, sub: [q.bad ? q.why : '', ...q.mistakes].filter(Boolean).join(' · ') || q.job.learn[0] })),
      note: 'Now swap places: a new code, and Control goes out on the Floor.', buttons: [{ label: 'Close', fn: () => { } }, { label: 'New shift', primary: true, fn: askCode }] });
    draw();
  }
  function choose(a) {
    asking = a;
    ui.card({ title: 'Which spare?', text: [a.q, 'The part number depends on what you can see. Describe it to Control and wait for an answer.'],
      choices: a.options.map(o => ({ label: o, keep: true, fn: () => {
        if (o === a.part) { asking = null; ui.card(null); toast(`${o} is ready: tap the ${a.kind === 'psu' ? 'power supply' : a.kind} again to fit it`); }
        else { runner.mistake(run, `Picked up the wrong spare (${o})`); toast('That spare does not fit. Check with Control'); }
      } })), buttons: [{ label: 'Look again', fn: () => { } }] });
    draw();
  }
  function draw() {
    if (!M) return; const n = reports.reduce((s, q) => s + q.mistakes.length, 0) + (run?.mistakes.length || 0);
    ui.bar({ title: 'On the Floor', parts: [over ? 'Shift finished' : run ? `Job ${at + 1} of ${M.jobs.length}, permit ${run.job.permit}` : 'No job open', over ? '' : clock(performance.now() - t0), `Mistakes ${n}`],
      buttons: over ? [{ label: 'Report', fn: debrief }, { label: 'New shift', fn: askCode }] : [asking ? { label: 'Choose the spare', on: true, fn: () => choose(asking) } : run ? { label: 'Rules', fn: rules } : { label: 'Enter permit', on: true, fn: () => askPermit(at < 0) }, { label: 'Leave', fn: leave }] });
  }
  function rules() { ui.card({ title: 'How it works', text: HOW, note: 'Pulling a healthy disk or power supply, or switching off the wrong server, is a major incident and ends the job.', buttons: [{ label: 'Back to work', primary: true, fn: () => { } }] }); }
  function leave() { ui.card({ title: 'Leave this shift?', text: ['Control will have to start a new one.'], buttons: [{ label: 'Leave', fn: askCode }, { label: 'Stay', primary: true, fn: () => { } }] }); }

  const NAMES = { server: 'Server', switch: 'Network switch', patch: 'Patch panel', ups: 'UPS', battery: 'Battery pack', enclosure: 'Blade enclosure', shelf: 'Shelf' };
  setInterval(() => { if (M && !over) draw(); }, 1000);
  document.body.classList.add('secret'); setTimeout(askCode, 0);
  return {
    secret: true,
    // what the panels may say about a device here: only what you could see by standing in front of it
    describe: (o) => { const d = o.userData.info, k = o.userData.model?.kind; return { title: `${NAMES[k] || 'Equipment'}${d.height_u ? `, ${d.height_u}U` : ''}`, name: /server|switch|patch|ups/.test(k || '') ? 'Read the label on the front' : '–' }; },
    gate: () => asking ? 'Choose the spare part first' : M && !run && !over ? 'No job is open: ask Control for a permit number' : null,
    onEvent(id, ev, arg) { if (!run) return; const a = run.job.asks?.[ev]; runner.event(id, ev, arg); if (a && run) choose(a); },
    state: () => ({ code: M?.code, at, job: run?.job, stage: run?.stage, asking, reports: reports.map(q => ({ n: q.job.n, bad: q.bad, mistakes: q.mistakes })), over }),
  };
}
