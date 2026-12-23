// Only completed active ancestors in this immutable run can contribute memory.
export function agentEvidence(run, node) {
  const out = run.steps[node.id].output;
  const parents = new Set([node.id]);
  const memory = [];
  const limit = node.memory ?? 0;
  if (limit) {
    for (const e of run.events.slice().reverse()) {
      if (e.kind !== 'succeeded' || !run.graph.edges.some(edge =>
        edge.from === e.node && parents.has(edge.to) &&
        (edge.when === 'always' || edge.when === String(run.steps[e.node].output?.condition)))) continue;
      parents.add(e.node);
      if (e.type === 'agent' && memory.length < limit) {
        memory.unshift({ node:e.node, agent:e.agent, answer:run.steps[e.node].output.values.at(-1).slice(0,500) });
      }
    }
  }
  const context = { priority:out.priority, values:[], memory };
  const values = node.tool === 'none' ? [] : node.tool === 'latest' ? out.values.slice(-1) : out.values;
  // Bound encoded data, including escaped controls. Never cut serialized JSON.
  const size = () => Buffer.byteLength(JSON.stringify(context));
  while (size()>4700) { context.memory.shift(); context.truncated=true; }
  for (const value of values.slice().reverse()) {
    context.values.unshift(value);
    if (size()>4700) {
      context.values.shift();
      context.truncated=true;
      break;
    }
  }
  return JSON.stringify(context);
}
