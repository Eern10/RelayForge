function add(p, tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  p.append(e);
  return e;
}
const time = (minute) =>
  new Date(minute * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function line(p, label, value) {
  const row = add(p, 'div', undefined, 'pulse-line');
  add(row, 'span', label, 'muted');
  add(row, 'strong', value);
}
function box(p, title) {
  const panel = add(p, 'section', undefined, 'panel');
  add(panel, 'h2', title);
  return panel;
}
export function mountMonitor(parent) {
  const root = add(parent, 'section', undefined, 'pulse');
  const head = add(root, 'div', undefined, 'pulse-head');
  add(head, 'h1', 'Live monitor', 'title');
  const toggle = add(head, 'button', 'Pause updates');
  const status = add(root, 'p', 'Connecting…', 'muted');
  const content = add(root, 'div');
  let paused = false,
    busy = false,
    last = 0,
    timer;
  function paint(m) {
    content.replaceChildren();
    for (const alert of m.alerts) add(content, 'p', alert, 'pulse-alert');
    const total = (key) => m.buckets.reduce((n, b) => n + b[key], 0);
    const grid = add(content, 'div', undefined, 'statgrid');
    for (const [name, value] of [
      ['Started · 30 min', total('total')],
      ['Active runs', m.active + ' / ' + m.capacity],
      ['Workers online', m.workers.length],
      ['Database probe', m.latencyMs + ' ms'],
    ]) {
      const metric = add(grid, 'div', undefined, 'metric');
      add(metric, 'label', name);
      add(metric, 'strong', value);
    }
    const panel = box(content, 'Workflow traffic');
    add(
      panel,
      'p',
      total('succeeded') +
        ' succeeded  ·  ' +
        total('failed') +
        ' failed  ·  ' +
        (total('total') - total('succeeded') - total('failed')) +
        ' active by start minute',
      'muted',
    );
    const bars = add(panel, 'div', undefined, 'pulse-bars');
    const peak = Math.max(1, ...m.buckets.map((b) => b.total));
    for (const b of m.buckets) {
      const bar = add(bars, 'div', undefined, 'pulse-bar');
      bar.title = time(b.minute) + ' · ' + b.total + ' started, ' + b.failed + ' failed';
      if (b.total) add(bar, 'small', b.total);
      for (const [kind, n] of [
        ['bad', b.failed],
        ['pending', b.total - b.failed - b.succeeded],
        ['done', b.succeeded],
      ]) {
        if (n) add(bar, 'span', undefined, kind).style.height = (n / peak) * 82 + '%';
      }
    }
    if (!total('total')) add(bars, 'span', 'No workflow starts in this window', 'pulse-empty');
    const axis = add(panel, 'div', undefined, 'pulse-axis');
    for (const i of [0, 10, 20, 29]) add(axis, 'span', time(m.buckets[i].minute));
    const row = add(content, 'div', undefined, 'pulse-grid');
    const system = box(row, 'Coordinator & storage');
    line(system, 'Serving instance', m.instance.slice(0, 8));
    line(
      system,
      'Role',
      m.mode === 'sqlite' ? 'Standalone' : m.leader ? 'Leader' : m.elected ? 'Standby' : 'Election pending',
    );
    line(system, 'Database', m.mode === 'sqlite' ? 'SQLite' : 'PostgreSQL');
    line(
      system,
      'Write access',
      m.database.readonly === 'off' && !m.database.replica ? 'Writable' : 'Read only',
    );
    if (m.mode === 'postgres') {
      line(system, 'Election term', m.epoch);
      line(system, 'Streaming replicas', m.database.streaming ?? 'Not visible');
    }
    const queue = box(row, 'Open work');
    if (!m.counts.length) add(queue, 'p', 'All runs have finished.', 'muted');
    for (const r of m.counts)
      line(
        queue,
        r.status.replaceAll('_', ' '),
        r.n + ' · oldest ' + Math.max(0, Math.floor((m.now - r.oldest) / 60000)) + ' min',
      );
    const workers = box(content, 'Connected workers');
    for (const w of m.workers) line(workers, w.worker, w.capabilities.join(' · '));
    if (!m.workers.length) add(workers, 'p', 'No heartbeat in the last 45 seconds.', 'muted');
  }
  function label() {
    status.textContent =
      (paused ? 'Paused' : 'Live · every 5 seconds') +
      (last ? ' · updated ' + new Date(last).toLocaleTimeString() : '');
  }
  async function refresh() {
    if (!root.isConnected) {
      clearInterval(timer);
      return;
    }
    if (paused || busy) return;
    busy = true;
    try {
      const res = await fetch('/api/monitor', { cache: 'no-store', signal: AbortSignal.timeout(7000) });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!paused && root.isConnected) {
        paint(data);
        last = data.now;
        status.className = 'muted';
        label();
      }
    } catch {
      status.className = 'pulse-alert';
      status.textContent = 'Monitor unavailable. Last values may be stale. Retrying…';
    } finally {
      busy = false;
    }
  }
  toggle.onclick = () => {
    paused = !paused;
    toggle.textContent = paused ? 'Resume updates' : 'Pause updates';
    label();
    if (!paused) refresh();
  };
  timer = setInterval(refresh, 5000);
  refresh();
}
