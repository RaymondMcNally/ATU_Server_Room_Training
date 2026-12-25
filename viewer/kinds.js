// What each device is, and what it is called. Shared by the 3D viewer and the Control Room page, so no three.js here.

// ---------------------------------------------------------------- classification
export function classify(type) {
  const t = type.toLowerCase();
  if (t.includes('loose')) return null;
  if (t.includes('server')) return { kind: 'server', style: t.includes('dell') ? 'dell' : t.includes('hpe') ? 'hpe' : 'generic' };
  if (t.includes('patch panel')) return { kind: 'patch' };
  if (t.includes('switch')) return { kind: 'switch', ports: t.includes('48') ? 48 : 24 };
  if (t.includes('battery')) return { kind: 'battery' };
  if (t.includes('ups')) return { kind: 'ups' };
  if (t.includes('enclosure')) return { kind: 'enclosure' };
  if (t.includes('lab')) return { kind: 'appliance', style: 'lab' };
  if (t.includes('shelf')) return { kind: 'shelf' };
  return { kind: 'appliance', style: t.includes('chassis') ? 'chassis' : 'generic' };
}

// Hostnames and service tags, worked out from the device list so every page gives a device the same name.
const ROLES = ['web', 'app', 'db', 'file', 'vm', 'mail', 'dc', 'bkp', 'mon', 'dev', 'lab', 'print'];
export function nameDevices(devs) {
  const ch = '0123456789BCDFGHJKLMNPQRSTVWXYZ'; let k = 0;
  for (const d of [...devs].sort((a, b) => a.id.localeCompare(b.id))) {
    const t = d.type.toLowerCase(), r = d.rack.toLowerCase();
    let h = 0; for (const c of d.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    d.serviceTag = Array.from({ length: 7 }, (_, i) => ch[(h >>> (i * 4)) % ch.length]).join('');
    if (t.includes('server')) { d.hostname = `atu-${ROLES[k % ROLES.length]}${String(Math.floor(k / ROLES.length) + 1).padStart(2, '0')}`; k++; }
    else if (t.includes('patch panel')) d.hostname = `pp-${r}-u${d.u_bottom}`;
    else if (t.includes('switch')) d.hostname = `sw-${r}-u${d.u_bottom}`;
    else if (t.includes('battery')) d.hostname = `ups-${r}-bp`;
    else if (t.includes('ups')) d.hostname = `ups-${r}` + (devs.filter(x => x.rack === d.rack && /ups/i.test(x.type) && !/battery/i.test(x.type)).length > 1 ? `-u${d.u_bottom}` : '');   // two in one rack: tell them apart
    d.power = true;
  }
  return devs;
}

// What runs on the servers, how many people notice when it stops, and whether its name is a plural
const SERVICE = { web: ['The website', 120], app: ['Student records', 80, 1], db: ['The databases', 150, 1], file: ['File storage', 100], vm: ['The virtual machines', 60, 1], mail: ['Email', 140], dc: ['Sign-in', 200], bkp: ['Backup', 0], mon: ['Monitoring', 0], dev: ['The development server', 10], lab: ['The lab computers', 40, 1], print: ['Printing', 25] };
export const serviceOf = (d) => SERVICE[(d.hostname || '').match(/^atu-([a-z]+)\d/)?.[1]] || ['The service', 20];
