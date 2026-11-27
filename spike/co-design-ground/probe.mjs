// Usage: node probe.mjs <address>   e.g. https://vasecreator-ground-check.NAME.workers.dev  or http://localhost:8787
// Prints results that map onto spec section 4 "Measured".
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!base) { console.error('usage: node probe.mjs <address>'); process.exit(2); }
const room = `probe-${Date.now()}`;
const wsUrl = `${base.replace(/^http/, 'ws')}/room/${room}/ws`;
const out = { sockets: false, sleep: false, checks: {} };

function open(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const got = [];
    const waiters = [];
    ws.onmessage = (e) => { got.push(JSON.parse(e.data)); waiters.splice(0).forEach((w) => w()); };
    ws.onopen = () => resolve({ name, ws, got, until: async (n, ms = 10000) => {
      const end = Date.now() + ms;
      while (got.length < n && Date.now() < end) await new Promise((r) => { waiters.push(r); setTimeout(r, 200); });
      return got.length >= n;
    } });
    ws.onerror = () => reject(new Error(`socket ${name} failed to open`));
  });
}

try {
  const a = await open('A');
  const b = await open('B');
  a.ws.send('from A');
  b.ws.send('from B');
  const bothA = await a.until(2), bothB = await b.until(2);
  out.sockets = bothA && bothB;
  console.log(`sockets: A got ${a.got.length}, B got ${b.got.length}`, JSON.stringify(a.got));
  const before = a.got.at(-1)?.count ?? 0;
  console.log('silent for 90 s ...');
  await new Promise((r) => setTimeout(r, 90000));
  a.ws.send('after the silence');
  const ok = await a.until(3) && await b.until(3);
  const last = a.got.at(-1);
  out.sleep = ok && last.count === before + 1 && last.text === 'after the silence' && a.ws.readyState === 1;
  console.log(`after silence: count ${before} -> ${last?.count}, sockets open: ${a.ws.readyState === 1 && b.ws.readyState === 1}`);
  a.ws.close(); b.ws.close();
} catch (e) {
  console.log('socket test failed:', e.message);
}

for (const [name, n] of [['preset', 20], ['tall', 20], ['extreme', 5]]) {
  const r = { ok: 0, n, failures: [], ms: [] };
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    try {
      const res = await fetch(`${base}/room/${room}/check?case=${name}`);
      const body = await res.text();
      if (res.ok) { r.ok++; r.ms.push(Math.round(performance.now() - t)); r.points = JSON.parse(body).pointCount; r.computeMs = JSON.parse(body).computeMs; }
      else r.failures.push(`${res.status} ${body.slice(0, 80)}`);
    } catch (e) { r.failures.push(`network: ${e.message}`); }
  }
  out.checks[name] = r;
}

console.log('\n=== Results for spec section 4 "Measured" ===');
console.log(`sockets (two in one room, both got both): ${out.sockets ? 'yes' : 'NO'}`);
console.log(`sleep (90 s silent, count continued, sockets kept): ${out.sleep ? 'yes' : 'NO'}`);
for (const [name, r] of Object.entries(out.checks)) {
  const fails = [...new Set(r.failures)];
  console.log(`${name}: ${r.ok} of ${r.n} answered; points ${r.points ?? '-'}; in-room compute ${r.computeMs?.toFixed?.(0) ?? '-'} ms (last); round trip ${r.ms.length ? Math.min(...r.ms) + '-' + Math.max(...r.ms) : '-'} ms${fails.length ? '; failures: ' + fails.join(' | ') : ''}`);
}
console.log('CPU time per request: read it from the `wrangler tail --format json` window (cpuTime / wallTime fields).');
