import {mountConnections} from '/connections.mjs';
import { teamWorkflow } from '/team.mjs';
import { writes, DAG_TYPES, WATCH_DAG, DEFAULT_DAG, validateDag, previewNode, AGENT_ROUTES, agentRoute } from '/dag.mjs';
const aliases = {
  summary: 'Worker pool',
  gmail: 'Gmail · review',
  slack: 'Slack · review',
  sheets: 'Sheets · review',
  github: 'GitHub API',
  npm: 'npm registry',
  agent: 'Read-only model',
  trigger: 'Wanda / orchestrator',
  route: 'Stark / analyst',
  transform: 'Stark / analyst',
  merge: 'Wanda / orchestrator',
  mock: 'Banner / recovery',
  approval: 'Thor / policy gate',
  effect: 'Vision / checkpoint',
};
const el = (p, tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  p.append(n);
  return n;
};
async function api(path, data, key) {
  const r = await fetch(
      path,
      data === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? {'Idempotency-Key':key} : {}) }, body: JSON.stringify(data) },
    ),
    v = await r.json();
  if (!r.ok) throw Error(v.error || 'Request failed');
  return v;
}
export async function mountDag(content) {
  const root = el(content, 'section', undefined, 'dag-workspace'),
    status = el(root, 'div', 'Loading workspace…', 'muted');
  let model = await api('/api/dag');
  if (!root.isConnected) return;
  status.remove();
  let base = model.version,
    graph = structuredClone(model.graph),
    selected = graph.nodes[0]?.id,
    selectedRun = model.runs[0]?.id,
    dirty = false,
    zoom = 0.72,
    priority = 'urgent',
    timeout = true,
    board,
    svg,
    inspector,
    runpanel,
    saveButton,
    runButton,
    notice,
    scaleLabel;
  const error = (e) => {
    notice.textContent = e.message || String(e);
    notice.classList.add('danger-text');
  };
  const control = (parent, label, fn, cls) => {
    const b = el(parent, 'button', label, cls);
    b.type = 'button';
    b.onclick = async () => {
      try {
        notice.textContent = '';
        notice.classList.remove('danger-text');
        await fn();
      } catch (e) {
        error(e);
      }
    };
    return b;
  };
  const dropdown = (p, items, label) => {
    const s = el(p, 'select');
    s.setAttribute('aria-label', label);
    for (const [value, name] of items) {
      const o = el(s, 'option', name);
      o.value = value;
    }
    return s;
  };
  const markDirty = () => {
    dirty = true;
    updateToolbar();
  };
  function updateToolbar() {
    if (saveButton) saveButton.disabled = !dirty;
    if (runButton) runButton.disabled = dirty;
    if (notice && !notice.classList.contains('danger-text'))
      notice.textContent = dirty
        ? 'Unsaved changes · save before running'
        : 'Saved · live connectors run on execution';
  }
  function edges() {
    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg',
      map = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const e of graph.edges) {
      const a = map.get(e.from),
        b = map.get(e.to);
      if (!a || !b) continue;
      const ax = a.x + 142,
        ay = a.y + 36,
        bx = b.x,
        by = b.y + 36,
        dx = Math.max(36, Math.abs(bx - ax) * 0.45);
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M ${ax} ${ay} C ${ax + dx} ${ay} ${bx - dx} ${by} ${bx} ${by}`);
      path.classList.add('dag-edge');
      if (e.when !== 'always') path.classList.add('branch-' + e.when);
      svg.append(path);
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('x', String((ax + bx) / 2));
      label.setAttribute('y', String((ay + by) / 2 - 7));
      label.classList.add('dag-edge-label');
      label.textContent = e.when === 'always' ? '' : e.when.toUpperCase();
      svg.append(label);
    }
  }
  function boardSize() {
    const w = Math.max(1280, ...graph.nodes.map((n) => n.x + 166)),
      h = Math.max(460, ...graph.nodes.map((n) => n.y + 110));
    board.style.width = w + 'px';
    board.style.height = h + 'px';
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    board.style.zoom = String(zoom);
    scaleLabel.textContent = Math.round(zoom * 100) + '%';
  }
  function paint() {
    board.querySelectorAll('.dag-node').forEach((n) => n.remove());
    boardSize();
    const run = dirty ? undefined : model.runs.find((r) => r.id === selectedRun && r.version === base);
    for (const n of graph.nodes) {
      const def = DAG_TYPES[n.type],
        s = run?.graph.nodes.some((v) => v.id === n.id && v.type === n.type)
          ? run.steps[n.id]?.status
          : undefined;
      const card = el(
        board,
        'button',
        undefined,
        'dag-node dag-' + n.type + (selected === n.id ? ' picked' : '') + (s ? ' state-' + s : ''),
      );
      card.type = 'button';
      card.style.left = n.x + 'px';
      card.style.top = n.y + 'px';
      card.setAttribute('aria-label', (n.label || def.title) + ', ' + def.description);
      card.setAttribute('aria-pressed', String(selected === n.id));
      const icon=el(card,'span',def.icon,'dag-icon');
      const portraitNames={agent:run?.steps[n.id]?.agent?.completedBy || (run?.job?.node===n.id && run.job.agent) || agentRoute(n),trigger:'Wanda',route:'Stark',transform:'Stark',merge:'Wanda',mock:'Banner',approval:'Thor',effect:'Vision',summary:'Stark'};
      if(portraitNames[n.type]&&typeof window.relayForgePortrait==='function'){
        icon.replaceChildren(window.relayForgePortrait(portraitNames[n.type],30));icon.classList.add('dag-character-icon');
      }
      const body = el(card, 'span', undefined, 'dag-node-text');
      el(body, 'strong', n.label || def.title);
      const execution = run?.steps[n.id]?.agent;
      el(body, 'small', execution ? execution.completedBy + ' · ' + s : s ? s.replaceAll('_', ' ') : aliases[n.type]);
      let drag = null;
      card.onpointerdown = (e) => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, ox: n.x, oy: n.y, moved: false };
        card.setPointerCapture(e.pointerId);
      };
      card.onpointermove = (e) => {
        if (!drag) return;
        const dx = (e.clientX - drag.x) / zoom,
          dy = (e.clientY - drag.y) / zoom;
        if (Math.abs(dx) + Math.abs(dy) < 4 && !drag.moved) return;
        drag.moved = true;
        n.x = Math.max(0, Math.min(3000, Math.round(drag.ox + dx)));
        n.y = Math.max(0, Math.min(1600, Math.round(drag.oy + dy)));
        card.style.left = n.x + 'px';
        card.style.top = n.y + 'px';
        boardSize();
        edges();
        markDirty();
      };
      card.onpointerup = () => {
        if (!drag) return;
        const moved = drag.moved;
        drag = null;
        selected = n.id;
        if (moved) {
          paintInspector();
          card.classList.add('picked');
        } else {
          paint();
          paintInspector();
        }
      };
      card.onpointercancel = () => {
        drag = null;
        paint();
        paintInspector();
      };
      card.onkeydown = (e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          n.x = Math.max(
            0,
            Math.min(3000, n.x + (e.key === 'ArrowRight' ? 12 : e.key === 'ArrowLeft' ? -12 : 0)),
          );
          n.y = Math.max(
            0,
            Math.min(1600, n.y + (e.key === 'ArrowDown' ? 12 : e.key === 'ArrowUp' ? -12 : 0)),
          );
          card.style.left = n.x + 'px';
          card.style.top = n.y + 'px';
          boardSize();
          edges();
          markDirty();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selected = n.id;
          paintInspector();
          board.querySelectorAll('.dag-node').forEach((b) => b.classList.toggle('picked', b === card));
        }
      };
    }
    edges();
  }
  function paintInspector() {
    inspector.replaceChildren();
    el(inspector, 'div', 'NODE CONFIGURATION', 'eyebrow');
    const n = graph.nodes.find((x) => x.id === selected);
    if (!n) return;
    el(inspector, 'h2', DAG_TYPES[n.type].title);
    el(inspector, 'p', aliases[n.type], 'tag');
    el(inspector, 'p', DAG_TYPES[n.type].description, 'muted');
    const rename = el(inspector, 'input');
    rename.type = 'text';
    rename.maxLength = 70;
    rename.placeholder = 'Custom node label';
    rename.value = n.label || '';
    rename.setAttribute('aria-label', 'Node label');
    rename.onchange = () => {
      n.label = rename.value.trim();
      markDirty();
      paint();
    };
    if (writes.includes(n.type)) {
      const field = (key, title, example, multi = false) => {
        const label = el(inspector, 'label', title, 'action-field');
        const input = el(label, multi ? 'textarea' : 'input');
        input.value = n[key] || '';
        input.placeholder = example;
        input.maxLength = multi ? 4000 : 254;
        input.oninput = () => {
          n[key] = input.value;
          markDirty();
        };
      };
      if (n.type === 'gmail') {
        field('target', 'Recipient', 'person@example.com');
        field('subject', 'Subject', 'Weekly report');
      } else if (n.type === 'slack') field('target', 'Channel ID', 'C0123456789');
      else {
        field('target', 'Spreadsheet ID', 'ID from the spreadsheet URL');
        field('range', 'Append range', 'Sheet1!A:C');
      }
      if (n.type === 'sheets') field('text', 'Row as JSON', '["Review", 42, true]', true);
      else field('text', 'Message', 'Plain text', true);
      const attach=el(inspector,'label',' Append latest output to '+(n.type==='sheets'?'row':'message'),'dag-checkbox');
      const flag=el(attach,'input');
      flag.type='checkbox';
      flag.checked=n.includeResult===true;
      flag.onchange=()=>{ n.includeResult=flag.checked; markDirty(); };
      el(
        inspector,
        'p',
        'This action pauses for review on every run. Confirm the exact payload in the VS Code terminal.',
        'muted',
      );
    }
    function setting(name, key, choices, fallback, numeric=false) {
      const label = el(inspector, 'label', name, 'action-field');
      const select = dropdown(label, choices, name);
      select.value = n[key] ?? fallback;
      select.onchange = () => { n[key] = numeric ? Number(select.value) : select.value; markDirty(); };
    }
    if (['github','npm','summary'].includes(n.type))
      setting('Maximum read attempts','maxAttempts',[[1,'1 · no retry'],[2,'2'],[3,'3']],3,true);
    if (['github', 'npm', 'agent'].includes(n.type)) {
      const ai = n.type === 'agent',
        field = ai ? 'task' : 'target';
      const name = ai ? 'Agent instructions' : n.type === 'github' ? 'Owner/repository' : 'Package name';
      el(inspector, 'strong', name);
      const input = el(inspector, ai ? 'textarea' : 'input');
      input.setAttribute('aria-label', name);
      input.value = n[field] || '';
      input.maxLength = ai ? 600 : 214;
      input.oninput = () => {
        n[field] = input.value;
        markDirty();
      };
      if (ai) {
        setting('Model provider','provider',[['apple','Apple Intelligence · Mac'],['deterministic-test','Deterministic test · no AI']],'apple');
        setting('Evidence tool','tool',[['upstream','Upstream values'],['latest','Latest value'],['none','Priority only']],'upstream');
        setting('Run memory','memory',[0,1,2,3,4].map(i=>[i,i ? 'Last '+i+' agent answers' : 'Off']),0,true);
        el(inspector,'small','Memory is separate from tool inputs and limited to completed agents on this run’s active path.','muted');
        const route = dropdown(inspector, Object.entries(AGENT_ROUTES).map(([lead, backup]) => [lead, lead + ' → ' + backup]), 'Primary / reserve agent');
        route.value = agentRoute(n);
        route.onchange = () => { n.agentRole = route.value; markDirty(); };
        el(inspector, 'small', 'Automatic failover uses another compatible worker; one primary attempt and one reserve attempt. No external write permissions.', 'muted');
      }
      if (n.type === 'github') {
        const auth = dropdown(
          inspector,
          [
            ['no', 'Public access'],
            ['yes', 'Worker GitHub token'],
          ],
          'Credential',
        );
        auth.value = n.auth ? 'yes' : 'no';
        auth.onchange = () => {
          n.auth = auth.value === 'yes';
          markDirty();
        };
        el(
          inspector,
          'small',
          'Manage the worker token in Terminal with npm run credential -- set. Never paste a token here.',
        );
      }
    }
    if (n.type === 'route') {
      const label=el(inspector,'label','Match latest output instead of priority','action-field');
      const text=el(label,'input');
      text.placeholder='Contains text · optional';
      text.maxLength=100;
      text.value=n.contains ?? '';
      text.oninput=()=>{if(text.value) n.contains=text.value; else delete n.contains; match.disabled=!!text.value; markDirty();};
      el(inspector, 'strong', 'True when priority is');
      const match = dropdown(
        inspector,
        [
          ['urgent', 'Urgent'],
          ['standard', 'Standard'],
        ],
        'Match priority',
      );
      match.disabled=!!n.contains;
      match.value = n.match ?? 'urgent';
      match.onchange = () => {
        n.match = match.value;
        markDirty();
        paint();
        paintInspector();
      };
    }
    control(inspector, 'Test through this node', () => {
      const result = previewNode(graph, { priority, timeout }, n.id);
      preview.textContent =
        (result.trace.at(-1)?.endsWith('queued')
          ? 'Preview stops before a live task. Run the saved workflow to continue.\n'
          : '') + JSON.stringify({ priority, timeout, ...result }, null, 2);
      preview.hidden = false;
    });
    const preview = el(inspector, 'pre', undefined, 'node-preview');
    preview.hidden = true;
    el(inspector, 'div', 'OUTGOING CONNECTIONS', 'eyebrow');
    for (const e of graph.edges.filter((e) => e.from === n.id)) {
      const row = el(inspector, 'div', undefined, 'dag-connection');
      const dest = graph.nodes.find((x) => x.id === e.to);
      el(
        row,
        'span',
        (e.when === 'always' ? '' : e.when + ': ') + (dest.label || DAG_TYPES[dest.type].title),
      );
      control(
        row,
        '×',
        () => {
          graph.edges = graph.edges.filter((x) => x.id !== e.id);
          markDirty();
          paint();
          paintInspector();
        },
        'danger',
      );
    }
    const candidates = graph.nodes.filter(
      (x) =>
        x.id !== n.id && x.type !== 'trigger' && !graph.edges.some((e) => e.from === n.id && e.to === x.id),
    );
    if (candidates.length) {
      const target = dropdown(
        inspector,
        candidates.map((x) => [x.id, x.label || DAG_TYPES[x.type].title]),
        'Connection target',
      );
      const condition = dropdown(
        inspector,
        n.type === 'route'
          ? [
              ['true', 'True branch'],
              ['false', 'False branch'],
            ]
          : [['always', 'Always']],
        'Connection condition',
      );
      control(inspector, '＋ Connect node', () => {
        graph.edges.push({ id: crypto.randomUUID(), from: n.id, to: target.value, when: condition.value });
        markDirty();
        paint();
        paintInspector();
      });
    }
    const remove = control(
      inspector,
      'Remove node',
      () => {
        graph.nodes = graph.nodes.filter((x) => x.id !== n.id);
        graph.edges = graph.edges.filter((e) => e.from !== n.id && e.to !== n.id);
        selected = graph.nodes[0]?.id;
        markDirty();
        paint();
        paintInspector();
      },
      'danger',
    );
    remove.disabled = n.type === 'trigger';
  }
  function paintRuns() {
    runpanel.replaceChildren();
    const list = el(runpanel, 'div', undefined, 'panel');
    el(list, 'h2', 'DAG execution history');
    if (!model.runs.length)
      el(list, 'p', 'Run the saved graph to see branch decisions, retries and approvals.');
    for (const r of model.runs) {
      const b = control(
        list,
        (r.source || 'manual') +
          ' · ' +
          (r.version ? 'v' + r.version : 'legacy') +
          ' · #' +
          r.id.slice(0, 8) +
          ' · ' +
          r.input.priority +
          ' · ' +
          r.status.replaceAll('_', ' '),
        () => {
          selectedRun = r.id;
          paint();
          paintRuns();
        },
        'run ' + (r.id === selectedRun ? 'sel' : ''),
      );
      b.setAttribute('aria-pressed', String(r.id === selectedRun));
    }
    const r = model.runs.find((x) => x.id === selectedRun);
    const details = el(runpanel, 'div', undefined, 'panel');
    el(details, 'h2', 'Execution trace');
    if (!r) {
      el(details, 'p', 'Select a run.');
      return;
    }
    el(
      details,
      'p',
      r.status.replaceAll('_', ' ') + ' · ' + r.effects.length + ' simulated effects recorded',
      r.status === 'succeeded' ? 'ok' : 'muted',
    );
    if (dirty || r.version !== base)
      el(details, 'p', 'This run uses a different snapshot from the canvas.', 'muted');
    if (r.review) {
      el(
        details,
        'h3',
        r.status === 'uncertain' ? 'Check delivery before resolving' : 'Live write · ' + r.review.action.type,
      );
      el(details, 'pre', JSON.stringify(r.review.action, null, 2), 'node-preview');
      if (['waiting_review', 'uncertain'].includes(r.status)) {
        el(details, 'p', 'Review in the VS Code terminal from the RelayForge folder.', 'muted');
        const cmd = 'npm run review -- ' + r.id;
        el(details, 'pre', cmd, 'node-preview');
        control(details, 'Copy review command', async () => {
          await navigator.clipboard.writeText(cmd);
          notice.textContent = 'Review command copied';
        });
      }
    }
    if (r.status === 'waiting_approval') {
      const actions = el(details, 'div', undefined, 'controls');
      control(
        actions,
        'Approve simulated effect',
        async () => {
          await api('/api/dag/run/' + r.id + '/decide', { approve: true });
          await poll();
        },
        'primary',
      );
      control(actions, 'Decline', async () => {
        await api('/api/dag/run/' + r.id + '/decide', { approve: false });
        await poll();
      });
    }
    for (const event of r.events) {
      const row = el(details, 'div', undefined, 'row');
      el(
        row,
        'strong',
        event.node + ' · ' + event.kind + (event.agent ? ' · ' + event.agent : ''),
        event.kind === 'failed' ? 'failed' : event.kind === 'retry' ? 'retry' : 'muted',
      );
      el(row, 'span', event.message + (event.provider ? ' · '+event.provider+' · '+event.worker : ''));
    }
    for (const n of r.graph.nodes.filter((n) => ['github', 'npm', 'agent', 'summary'].includes(n.type))) {
      const step = r.steps[n.id];
      if (step.status === 'succeeded') {
        el(details, 'strong', n.label || DAG_TYPES[n.type].title);
        el(details, 'pre', step.output.values.at(-1), 'node-preview');
      }
      if (step.status === 'waiting_worker' && !model.workers.some((w) => w.capabilities.includes(n.type==='agent' && n.provider==='deterministic-test' ? 'agent-test' : n.type)))
        el(
          details,
          'p',
          n.provider==='deterministic-test' ? 'Test worker offline. Use npm run test:centre in a separate terminal.' : 'Waiting for a compatible worker. For Apple Intelligence, run npm run agent and restart the worker.',
          'muted',
        );
    }
    const data = el(details, 'details');
    el(data, 'summary', 'Inspect step output JSON');
    el(data, 'pre', JSON.stringify(r.steps, null, 2));
  }
  async function poll() {
    const next = await api('/api/dag');
    if (!root.isConnected) return;
    const changed = JSON.stringify(next.runs) !== JSON.stringify(model.runs);
    const refresh = next.version !== model.version || next.published !== model.published;
    model = next;
    connectionStatus();
    showRuntime();
    if (refresh) paintVersions();
    if (changed) {
      if (!selectedRun) selectedRun = model.runs[0]?.id;
      paint();
      paintRuns();
    }
  }
  el(root, 'h1', 'Mission control', 'title');
  el(root, 'p', 'v1.2 · Read APIs, analyze data and review every live write before delivery.', 'subtitle');
  const versions = el(root, 'div', undefined, 'dag-toolbar');
  const runtime = el(root, 'div', undefined, 'dag-toolbar');
  const health = el(runtime, 'strong');
  const when = el(runtime, 'span', undefined, 'muted');
  const minutes = el(runtime, 'input');
  minutes.type = 'number';
  minutes.min = 1;
  minutes.max = 10080;
  minutes.value = model.schedule?.minutes || 60;
  minutes.setAttribute('aria-label', 'Interval in minutes');
  el(runtime, 'span', 'min');
  const lane = dropdown(
    runtime,
    [
      ['standard', 'Standard'],
      ['urgent', 'Urgent'],
    ],
    'Scheduled priority',
  );
  lane.value = model.schedule?.priority || 'standard';
  control(runtime, 'Set schedule', async () => {
    if (dirty) throw Error('Save your changes before scheduling.');
    await api('/api/dag/schedule', {
      base,
      enabled: true,
      minutes: Number(minutes.value),
      priority: lane.value,
    });
    await poll();
  });
  const stop = control(runtime, 'Stop schedule', async () => {
    await api('/api/dag/schedule', { enabled: false });
    await poll();
  });
  function showRuntime() {
    const s = model.schedule;
    health.textContent =
      (model.mode === 'postgres' ? 'Cluster · term ' + model.epoch + ' · ' : 'Local · ') +
      model.workers.length +
      ' workers · ' +
      (model.workers.some((w) => w.capabilities.includes('agent')) ? 'AI worker connected' : 'No AI worker') + (model.workers.some(w=>w.capabilities.includes('agent-test')) ? ' · deterministic test enabled' : '');
    health.title =
      (model.mode === 'postgres'
        ? 'Coordinator ' + model.instance.slice(0, 8) + (model.leader ? ' · leader' : ' · standby') + ' | '
        : '') + model.workers.map((w) => w.worker + ' · ' + w.capabilities.join(', ')).join(' | ');
    const label = s
      ? 'v' +
        s.version +
        ' · ' +
        s.priority +
        ' every ' +
        s.minutes +
        ' min · next ' +
        new Date(s.next).toLocaleString()
      : 'Schedule off';
    if (when.textContent !== label) when.textContent = label;
    stop.disabled = !s;
  }
  showRuntime();
  const integrations = el(root, 'details', undefined, 'hook-example');
  const summary = el(integrations, 'summary');
  function connectionStatus() {
    summary.textContent = 'OAuth connections · ' + (model.connections.join(', ') || 'No accounts linked');
  }
  connectionStatus();
  integrations.addEventListener('toggle',()=>{if(integrations.open) mountConnections(integrations);},{once:true});
  el(
    integrations,
    'p',
    'Connect below or use the VS Code terminal commands. Each service has one connection.',
  );
  for (const type of writes) el(integrations, 'pre', 'npm run connect -- ' + type, 'node-preview');
  el(
    integrations,
    'p',
    'Review all pending deliveries with npm run review. Approval is required even for scheduled or webhook runs.',
  );
  const example = el(root, 'details', undefined, 'hook-example');
  el(example, 'summary', 'Send a local webhook event');
  el(
    example,
    'p',
    'Publish a version first. Use a new event key for each admission. Repeating a key returns the original run.',
  );
  el(
    example,
    'pre',
    `curl ${location.origin}/hooks/admissions ${model.securedHook ? '-H "Authorization: Bearer $RELAY_WEBHOOK_TOKEN" ' : ''}-H 'Content-Type: application/json' -H 'Idempotency-Key: admission-001' -d '{"priority":"urgent"}'`,
  );
  function paintVersions() {
    versions.replaceChildren();
    el(versions, 'strong', 'Draft v' + base);
    const history = dropdown(
      versions,
      model.history.map((x) => [x.id, 'v' + x.id + ' · ' + new Date(x.created).toLocaleString()]),
      'Version history',
    );
    control(versions, 'Load as draft', async () => {
      if (dirty) throw Error('Save or discard edits before loading a version.');
      const snapshot = await api('/api/dag/versions/' + history.value);
      if (dirty) return;
      graph = snapshot.graph;
      base = model.version;
      selected = graph.nodes[0].id;
      dirty = snapshot.id !== base;
      paint();
      paintInspector();
      paintRuns();
      updateToolbar();
      paintVersions();
    });
    control(versions, 'Discard edits', () => {
      graph = structuredClone(model.graph);
      base = model.version;
      dirty = false;
      selected = graph.nodes[0].id;
      paint();
      paintInspector();
      paintRuns();
      updateToolbar();
      paintVersions();
    });
    el(versions, 'span', model.published ? 'Webhook · v' + model.published : 'Webhook off', 'tag');
    const publish = async (enabled) => {
      if (enabled && dirty) throw Error('Save changes before publishing.');
      await api('/api/dag/publish', { base, enabled });
      await poll();
    };
    if (model.published !== base) control(versions, 'Publish v' + base, () => publish(true));
    if (model.published) control(versions, 'Disable webhook', () => publish(false));
    if (base !== model.version)
      el(versions, 'span', 'A newer version exists. Load it to continue.', 'danger-text');
  }
  const top = el(root, 'div', undefined, 'dag-toolbar');
  const nodeType = dropdown(
    top,
    Object.entries(DAG_TYPES)
      .filter(([k]) => k !== 'trigger')
      .map(([k, v]) => [k, v.title]),
    'Node type',
  );
  nodeType.value = 'gmail';
  control(top, '＋ Add node', () => {
    if (graph.nodes.length >= 32) throw Error('32-node limit');
    const id = crypto.randomUUID();
    const preset = WATCH_DAG.nodes.find((n) => n.type === nodeType.value);
    graph.nodes.push({
      ...preset,
      id,
      type: nodeType.value,
      x: 30 + (graph.nodes.length % 6) * 172,
      y: 20 + Math.floor(graph.nodes.length / 6) * 106,
    });
    selected = id;
    markDirty();
    paint();
    paintInspector();
  });
  control(top, 'New write workflow', () => {
    if (dirty) throw Error('Save or discard edits first.');
    if (!writes.includes(nodeType.value))
      throw Error('Select Send Gmail, Post to Slack or Append Sheets row first.');
    graph = {
      nodes: [
        { id: 'start', type: 'trigger', x: 125, y: 160 },
        { id: 'delivery', type: nodeType.value, x: 430, y: 160 },
      ],
      edges: [{ id: 'send', from: 'start', to: 'delivery', when: 'always' }],
    };
    selected = 'delivery';
    markDirty();
    paint();
    paintInspector();
    paintRuns();
  });
  control(top, 'Agent team', () => {
    if (dirty) throw Error('Save or discard edits before loading a template.');
    const testing = model.workers.some(w => w.capabilities.includes('agent-test'));
    graph = teamWorkflow(testing ? 'deterministic-test' : 'apple');
    selected='agent0';
    markDirty(); paint(); paintInspector(); paintRuns();
    notice.textContent = testing ? 'Unsaved · deterministic test team, no AI' : 'Unsaved · Apple Intelligence team';
  });
  control(top, 'Repository monitor', () => {
    if (dirty) throw Error('Save or discard edits before loading the template.');
    graph = structuredClone(WATCH_DAG);
    selected = 'repo';
    markDirty();
    paint();
    paintInspector();
    paintRuns();
  });
  control(top, 'Reset demo', () => {
    graph = structuredClone(DEFAULT_DAG);
    selected = graph.nodes[0].id;
    markDirty();
    paint();
    paintInspector();
  });
  saveButton = control(
    top,
    'Save workflow',
    async () => {
      validateDag(graph);
      const saved = await api('/api/dag/graph', { graph, base });
      base = saved.id;
      dirty = JSON.stringify(saved.graph) !== JSON.stringify(graph);
      await poll();
      paintVersions();
      paint();
      paintRuns();
      updateToolbar();
    },
    'primary',
  );
  notice = el(top, 'span', undefined, 'muted');
  const layout = el(root, 'div', undefined, 'dag-layout'),
    canvas = el(layout, 'section', undefined, 'dag-canvas');
  const strip = el(canvas, 'div', undefined, 'dag-strip');
  el(strip, 'strong', 'Connected graph');
  el(strip, 'span', 'TRUE / FALSE · DAG', 'tag');
  control(strip, '−', () => {
    zoom = Math.max(0.4, zoom - 0.1);
    boardSize();
    edges();
  });
  scaleLabel = el(strip, 'span', '72%', 'tag');
  control(strip, '+', () => {
    zoom = Math.min(1.25, zoom + 0.1);
    boardSize();
    edges();
  });
  const viewport = el(canvas, 'div', undefined, 'dag-viewport');
  board = el(viewport, 'div', undefined, 'dag-board');
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('dag-wires');
  svg.setAttribute('aria-hidden', 'true');
  board.append(svg);
  inspector = el(layout, 'section', undefined, 'inspector');
  const runbar = el(root, 'section', undefined, 'dag-toolbar');
  el(runbar, 'strong', 'Run a synthetic event');
  const p = dropdown(
    runbar,
    [
      ['urgent', 'Urgent admission'],
      ['standard', 'Standard admission'],
    ],
    'Event priority',
  );
  p.value = priority;
  p.onchange = () => (priority = p.value);
  const label = el(runbar, 'label', ' Simulate timeout', 'dag-checkbox');
  const check = el(label, 'input');
  check.type = 'checkbox';
  check.checked = timeout;
  check.onchange = () => (timeout = check.checked);
  let pendingAdmission;
  runButton = control(
    runbar,
    '▶ Run saved graph',
    async () => {
      const input={priority,timeout,base};
      const signature=JSON.stringify(input);
      if (pendingAdmission?.signature!==signature) pendingAdmission={signature,key:crypto.randomUUID()};
      runButton.disabled=true;
      let r;
      try { r=await api('/api/dag/run',input,pendingAdmission.key); pendingAdmission=null; }
      finally { updateToolbar(); }
      selectedRun = r.id;
      await poll();
    },
    'primary',
  );
  const management=el(root,'details',undefined,'command-management');
  el(management,'summary','Workflow configuration · versions, scheduling and connectors');
  management.append(versions,runtime,integrations,example);
  runpanel = el(root, 'div', undefined, 'grid');
  paintVersions();
  paint();
  paintInspector();
  paintRuns();
  updateToolbar();
  let polling = false;
  const timer = setInterval(async () => {
    if (!root.isConnected) {
      clearInterval(timer);
      return;
    }
    if (polling) return;
    polling = true;
    try {
      await poll();
    } catch (e) {
      error(e);
    } finally {
      polling = false;
    }
  }, 700);
}
