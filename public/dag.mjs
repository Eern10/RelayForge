// Pure, serializable DAG execution core. Every transition produces a new snapshot.
export const DAG_TYPES = {
  summary: {
    title: 'Text statistics',
    icon: 'Σ',
    description: 'Count words, lines and characters in upstream values on a worker.',
  },
  mail_intake: { title: 'Gmail pilot intake', icon: 'G', description: 'Read one authorized pilot page, run the private inbox analysis graph and return counts only.' },
  gmail: { title: 'Send Gmail', icon: 'G', description: 'Send one plain-text message after human review.' },
  slack: {
    title: 'Post to Slack',
    icon: 'S',
    description: 'Post a message to a channel after human review.',
  },
  sheets: {
    title: 'Append Sheets row',
    icon: '+',
    description: 'Append one row of raw values after human review.',
  },
  github: {
    title: 'GitHub repository',
    icon: 'GH',
    description: 'Read repository metrics from api.github.com.',
  },
  npm: { title: 'npm package', icon: 'N', description: 'Fetch the latest release from registry.npmjs.org.' },
  agent: {
    title: 'AI agent',
    icon: 'AI',
    description: 'Use a read-only model with scoped inputs and optional run memory.',
  },
  trigger: { title: 'Manual trigger', icon: '↯', description: 'Accept a validated synthetic event.' },
  route: {
    title: 'Condition',
    icon: '⇄',
    description: 'Route urgent and standard priority down distinct paths.',
  },
  transform: {
    title: 'Transform data',
    icon: 'ƒ',
    description: 'Map the input priority into a named output.',
  },
  merge: {
    title: 'Merge',
    icon: '⋈',
    description: 'Wait for all predecessors; collect active branch outputs.',
  },
  mock: {
    title: 'Mock API',
    icon: '⌘',
    description: 'Simulate an API timeout, then retry without repeating upstream nodes.',
  },
  approval: {
    title: 'Human approval',
    icon: '✓',
    description: 'Pause pending an explicit operator decision.',
  },
  effect: {
    title: 'Record result',
    icon: '◎',
    description: 'Record one simulated local effect after approval.',
  },
};
export const DEFAULT_DAG = {
  nodes: [
    { id: 'start', type: 'trigger', x: 28, y: 198 },
    { id: 'route', type: 'route', x: 210, y: 198 },
    { id: 'urgent', type: 'transform', x: 392, y: 74, label: 'Urgent lane' },
    { id: 'standard', type: 'transform', x: 392, y: 322, label: 'Standard lane' },
    { id: 'join', type: 'merge', x: 574, y: 198 },
    { id: 'lookup', type: 'mock', x: 756, y: 198 },
    { id: 'approve', type: 'approval', x: 938, y: 198 },
    { id: 'result', type: 'effect', x: 1120, y: 198 },
  ],
  edges: [
    ['start', 'route', 'always'],
    ['route', 'urgent', 'true'],
    ['route', 'standard', 'false'],
    ['urgent', 'join', 'always'],
    ['standard', 'join', 'always'],
    ['join', 'lookup', 'always'],
    ['lookup', 'approve', 'always'],
    ['approve', 'result', 'always'],
  ].map(([from, to, when], i) => ({ id: 'e' + i, from, to, when })),
};
// Stable logical identities; both agents use the same scoped, read-only worker contract.
export const AGENT_ROUTES = Object.freeze({
  Wanda: 'Doctor Strange', Stark: 'Shuri', Vision: 'Black Panther',
  Banner: 'Spider-Man', Thor: 'Captain America',
});
export const agentRoute = n => n.agentRole || 'Wanda';
const MAX = 32;
const key = /^[a-zA-Z0-9_-]{1,80}$/;
export function validateDag(g) {
  if (
    !g ||
    !Array.isArray(g.nodes) ||
    !Array.isArray(g.edges) ||
    g.nodes.length < 2 ||
    g.nodes.length > MAX ||
    g.edges.length > 128
  )
    throw Error('Use 2–32 nodes and at most 128 edges.');
  const nodes = new Map(),
    incoming = new Map(),
    outgoing = new Map(),
    edgeIds = new Set(),
    pairs = new Set();
  for (const n of g.nodes) {
    if (
      !n ||
      typeof n.id !== 'string' ||
      !key.test(n.id) ||
      nodes.has(n.id) ||
      typeof n.type !== 'string' ||
      !Object.hasOwn(DAG_TYPES, n.type) ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      n.x < 0 ||
      n.x > 3000 ||
      n.y < 0 ||
      n.y > 1600 ||
      (n.label !== undefined && (typeof n.label !== 'string' || n.label.length > 70))
    )
      throw Error('Invalid node.');
    if (n.type === 'route' && n.match !== undefined && !['urgent', 'standard'].includes(n.match))
      throw Error('Invalid priority condition.');
    if (n.type === 'route' && n.contains !== undefined &&
        (typeof n.contains !== 'string' || !n.contains.trim() || n.contains.length > 100))
      throw Error('Enter 1–100 characters to match in the latest result.');
    validateTask(n);
    if (writes.includes(n.type)) {
      if (n.includeResult !== undefined && typeof n.includeResult !== 'boolean') throw Error('Invalid result attachment');
      actionFor(n);
    }
    nodes.set(n.id, n);
    incoming.set(n.id, []);
    outgoing.set(n.id, []);
  }
  const roots = g.nodes.filter((n) => n.type === 'trigger');
  if (roots.length !== 1) throw Error('Exactly one trigger is required.');
  for (const e of g.edges) {
    if (
      !e ||
      typeof e.id !== 'string' ||
      !key.test(e.id) ||
      edgeIds.has(e.id) ||
      !nodes.has(e.from) ||
      !nodes.has(e.to) ||
      e.from === e.to ||
      pairs.has(e.from + '>' + e.to) ||
      !['always', 'true', 'false'].includes(e.when)
    )
      throw Error('Invalid or duplicate connection.');
    if (nodes.get(e.from).type === 'route' ? e.when === 'always' : e.when !== 'always')
      throw Error('Only condition nodes have true/false outputs.');
    if (nodes.get(e.to).type === 'trigger') throw Error('A trigger cannot have incoming connections.');
    edgeIds.add(e.id);
    pairs.add(e.from + '>' + e.to);
    incoming.get(e.to).push(e);
    outgoing.get(e.from).push(e);
  }
  for (const n of nodes.values()) {
    if (n.type !== 'trigger' && !incoming.get(n.id).length)
      throw Error('All nodes must be connected to the trigger.');
    if (
      n.type === 'route' &&
      (!outgoing.get(n.id).some((e) => e.when === 'true') ||
        !outgoing.get(n.id).some((e) => e.when === 'false'))
    )
      throw Error('A condition needs both true and false branches.');
  }
  const degree = new Map([...incoming].map(([id, es]) => [id, es.length])),
    queue = [roots[0].id],
    order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const e of outgoing.get(id)) {
      const d = degree.get(e.to) - 1;
      degree.set(e.to, d);
      if (d === 0) queue.push(e.to);
    }
  }
  if (order.length !== nodes.size) throw Error('Cycles or unreachable nodes are not allowed.');
  return { nodes, incoming, outgoing, order };
}
export function createDagRun(graph, input) {
  validateDag(graph);
  if (!input || !['urgent', 'standard'].includes(input.priority) || typeof input.timeout !== 'boolean')
    throw Error('Invalid demo input.');
  return {
    id: crypto.randomUUID(),
    created: Date.now(),
    graph: structuredClone(graph),
    input: { priority: input.priority, timeout: input.timeout },
    status: 'queued',
    steps: Object.fromEntries(graph.nodes.map((n) => [n.id, { status: 'pending', attempts: 0 }])),
    events: [],
    effects: [],
    due: 0,
  };
}
const terminal = (s) => ['succeeded', 'skipped'].includes(s.status);
function outgoingActive(e, steps) {
  const s = steps[e.from];
  return s.status === 'succeeded' && (e.when === 'always' || e.when === String(s.output?.condition));
}
function record(r, n, kind, message, now) {
  r.events.push({ node: n.id, type: n.type, kind, message, at: now, attempt: r.steps[n.id].attempts });
}
export function stepDag(run, now = Date.now(), scope) {
  if (!['queued', 'retry_wait'].includes(run.status) || run.due > now) return run;
  const r = structuredClone(run),
    { order, nodes, incoming } = validateDag(r.graph);
  const id = order.find((id) => {
    if (scope && !scope.has(id)) return false;
    const s = r.steps[id];
    return (
      ['pending', 'retry_wait'].includes(s.status) && incoming.get(id).every((e) => terminal(r.steps[e.from]))
    );
  });
  if (!id) {
    r.status = Object.values(r.steps).every(terminal) ? 'succeeded' : 'failed';
    return r;
  }
  const n = nodes.get(id),
    s = r.steps[id],
    active = incoming.get(id).filter((e) => outgoingActive(e, r.steps));
  if (n.type !== 'trigger' && !active.length) {
    s.status = 'skipped';
    record(r, n, 'skipped', 'Inactive branch', now);
  } else {
    const inputs = active.map((e) => r.steps[e.from].output);
    const inherited = {
      priority: r.input.priority,
      approved: inputs.length > 0 && inputs.every((x) => x.approved === true),
      values: inputs.flatMap((x) => x.values || []),
    };
    if (inherited.values.length > 256) {
      s.status = 'failed';
      r.status = 'failed';
      record(r, n, 'failed', 'Too many merged values', now);
      return r;
    }
    s.attempts++;
    if (n.type === 'trigger') s.output = { priority: r.input.priority, approved: false, values: [] };
    else if (n.type === 'route')
      s.output = { ...inherited, condition: n.contains === undefined
        ? r.input.priority === (n.match ?? 'urgent')
        : (inherited.values.at(-1) ?? '').includes(n.contains) };
    else if (n.type === 'transform')
      s.output = { ...inherited, values: [...inherited.values, n.label || n.id] };
    else if (n.type === 'merge') s.output = inherited;
    else if (writes.includes(n.type)) {
      s.output = inherited;
      try {
        r.review = { node: id, action: reviewedAction(n, inherited) };
      } catch {
        s.status = r.status = 'failed';
        record(r,n,'failed','Missing or invalid upstream result. No request sent.',now);
        return r;
      }
      s.status = r.status = 'waiting_review';
      record(r, n, 'review', 'A separate human decision is required for this write', now);
      return r;
    } else if (n.type === 'mail_intake') {
      s.status = r.status = 'waiting_mail'; s.output = inherited;
      record(r,n,'queued','Waiting for scoped Gmail intake',now);return r;
    } else if (['github', 'npm', 'agent', 'summary'].includes(n.type)) {
      s.status = 'waiting_worker';
      s.output = inherited;
      r.status = 'waiting_worker';
      r.job = { node: id, type: n.type, attempt: 0, available: now, ...(n.type === 'agent' ? { primary: agentRoute(n), reserve: AGENT_ROUTES[agentRoute(n)], initialDeadline: now + 120000 } : {}) };
      record(r, n, 'queued', 'Waiting for a worker', now);
      return r;
    } else if (n.type === 'mock' && r.input.timeout && s.attempts === 1) {
      s.status = 'retry_wait';
      r.status = 'retry_wait';
      r.due = now + 500;
      record(r, n, 'retry', 'Temporary simulated API timeout; retry scheduled', now);
      return r;
    } else if (n.type === 'mock') s.output = { ...inherited, values: [...inherited.values, 'mock-api-ok'] };
    else if (n.type === 'approval') {
      s.status = 'waiting_approval';
      s.output = inherited;
      r.status = 'waiting_approval';
      r.due = 0;
      record(r, n, 'waiting', 'Explicit human approval required', now);
      return r;
    } else if (n.type === 'effect') {
      if (!inherited.approved) {
        s.status = 'failed';
        r.status = 'failed';
        record(r, n, 'failed', 'Effect blocked: no approved active input', now);
        return r;
      }
      const key = r.id + ':' + id;
      if (!r.effects.includes(key)) r.effects.push(key);
      s.output = inherited;
    }
    s.status = 'succeeded';
    record(r, n, 'succeeded', n.type === 'effect' ? 'Simulated result recorded once' : 'Step completed', now);
  }
  r.due = 0;
  r.status = Object.values(r.steps).every(terminal) ? 'succeeded' : 'queued';
  return r;
}
export function decideDag(run, approve, now = Date.now()) {
  if (run.status !== 'waiting_approval' || typeof approve !== 'boolean')
    throw Error('No pending operator decision.');
  const r = structuredClone(run),
    id = Object.keys(r.steps).find((k) => r.steps[k].status === 'waiting_approval'),
    s = r.steps[id];
  if (!id) throw Error('Missing approval step');
  if (!approve) {
    s.status = 'failed';
    r.status = 'failed';
    record(
      r,
      r.graph.nodes.find((n) => n.id === id),
      'failed',
      'Operator declined',
      now,
    );
    return r;
  }
  s.status = 'succeeded';
  s.output.approved = true;
  r.status = 'queued';
  record(
    r,
    r.graph.nodes.find((n) => n.id === id),
    'succeeded',
    'Human authorized this workflow step',
    now,
  );
  return r;
}

// Coordinator-only completion; browser preview never reads Gmail.
export function completeMailIntake(run, result, now=Date.now()) {
  if(run.status!=='waiting_mail') throw Error('No pending Gmail intake');
  const r=structuredClone(run), n=r.graph.nodes.find(x=>x.type==='mail_intake'&&r.steps[x.id].status==='waiting_mail');
  if(!n)throw Error('Missing Gmail intake node');
  const s=r.steps[n.id];
  if(!result){s.status=r.status='failed';record(r,n,'failed','Gmail pilot unavailable or blocked; no outgoing effect',now);return r;}
  const {total,review,quarantine,drafts}=result;
  if(![total,review,quarantine,drafts].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('Invalid aggregate counts');
  s.output={...s.output,values:[...s.output.values,JSON.stringify({total,review,quarantine,drafts})]};s.status='succeeded';
  r.status=Object.values(r.steps).every(terminal)?'succeeded':'queued';record(r,n,'succeeded','Scoped Gmail page processed; private content stays in Mail Operations',now);return r;
}
// Evaluate only ancestors and the selected node. Never authorize or record an effect.
export function previewNode(graph, input, target) {
  const { incoming, order } = validateDag(graph);
  if (!incoming.has(target)) throw Error('Select a node.');
  const scope = new Set([target]);
  for (const id of order.reverse()) {
    if (scope.has(id)) for (const edge of incoming.get(id)) scope.add(edge.from);
  }
  let run = createDagRun(graph, input);
  while (['queued', 'retry_wait'].includes(run.status) && !terminal(run.steps[target])) {
    run = stepDag(run, run.due, scope);
  }
  return { step: run.steps[target], trace: run.events.map((e) => e.node + ' · ' + e.kind) };
}

export function validateTask(n) {
  if (['github','npm','summary'].includes(n.type) && n.maxAttempts !== undefined &&
      (!Number.isInteger(n.maxAttempts) || n.maxAttempts < 1 || n.maxAttempts > 3))
    throw Error('Choose one to three read attempts.');
  if (n.type === 'agent' && (
    ![undefined,'apple','deterministic-test'].includes(n.provider) ||
    ![undefined,'upstream','latest','none'].includes(n.tool) ||
    (n.memory !== undefined && (!Number.isInteger(n.memory) || n.memory < 0 || n.memory > 4))))
    throw Error('Invalid agent provider, evidence tool or memory limit.');
  if (
    n.type === 'github' &&
    (typeof n.target !== 'string' ||
      !/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_][a-zA-Z0-9._-]{0,99}$/.test(n.target) ||
      ![undefined, false, true].includes(n.auth))
  )
    throw Error('Enter a GitHub owner/repository and valid credential selection.');
  if (
    n.type === 'npm' &&
    (typeof n.target !== 'string' ||
      n.target.length > 214 ||
      !/^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(n.target))
  )
    throw Error('Enter an npm package name.');
  if (n.type === 'agent' && (typeof n.task !== 'string' || !n.task.trim() || n.task.length > 600 || (n.agentRole !== undefined && !Object.hasOwn(AGENT_ROUTES, n.agentRole))))
    throw Error('Enter an agent task (up to 600 characters).');
}

export const WATCH_DAG = {
  nodes: [
    { id: 'event', type: 'trigger', x: 32, y: 185 },
    { id: 'repo', type: 'github', target: 'n8n-io/n8n', x: 245, y: 80 },
    { id: 'release', type: 'npm', target: 'n8n', x: 245, y: 290 },
    { id: 'combine', type: 'merge', x: 475, y: 185 },
    {
      id: 'review',
      type: 'agent',
      task: 'Use inspectWorkflow to summarize the repository metrics and latest package version. Cite exact numbers.',
      x: 690,
      y: 185,
    },
  ],
  edges: [
    ['event', 'repo'],
    ['event', 'release'],
    ['repo', 'combine'],
    ['release', 'combine'],
    ['combine', 'review'],
  ].map(([from, to], i) => ({ id: 'watch' + i, from, to, when: 'always' })),
};

export const writes = ['gmail', 'slack', 'sheets'];
export function actionFor(n) {
  const valid = (v, max) =>
    typeof v === 'string' &&
    v.trim() &&
    v.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
  const target = n.target;
  if (!valid(target, 254) || /[\r\n]/.test(target)) throw Error('Enter the write destination.');
  if (n.type === 'sheets') {
    if (
      !/^[a-zA-Z0-9_-]{10,150}$/.test(target) ||
      !valid(n.range, 100) ||
      !/^([A-Za-z0-9 _-]+!)?[A-Z]{1,3}[1-9]?[0-9]*:[A-Z]{1,3}[0-9]*$/.test(n.range)
    )
      throw Error('Enter a spreadsheet ID and A1 range such as Sheet1!A:C.');
    let cells;
    try {
      cells = JSON.parse(n.text);
    } catch {}
    if (
      !Array.isArray(cells) ||
      !cells.length ||
      cells.length > 50 ||
      JSON.stringify(cells).length > 4000 ||
      !cells.every((x) => typeof x === 'string' || Number.isFinite(x) || typeof x === 'boolean')
    )
      throw Error('Enter a JSON array of 1–50 simple cell values.');
    return { type: n.type, target, range: n.range, cells };
  }
  if (!valid(n.text, 3500)) throw Error('Enter a message of up to 3500 characters.');
  if (n.type === 'gmail') {
    if (
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}$/.test(target) ||
      !valid(n.subject, 120) ||
      /[\r\n]/.test(n.subject)
    )
      throw Error('Enter a single recipient and a single-line subject.');
    return { type: n.type, target, subject: n.subject, text: n.text };
  }
  if (n.type !== 'slack' || !/^C[A-Z0-9]{7,19}$/.test(target))
    throw Error('Enter a public Slack channel ID beginning with C.');
  return { type: n.type, target, text: n.text };
}

// Only the message body or a RAW cell may include workflow data. Destinations stay literal.
export function reviewedAction(node, output) {
  if (!node.includeResult) return actionFor(node);
  const value=output.values.at(-1);
  if (typeof value !== 'string' || !value.trim()) throw Error('No result');
  const text=node.type==='sheets' ? JSON.stringify([...JSON.parse(node.text),value]) : node.text+'\n'+value;
  return actionFor({...node,text});
}
