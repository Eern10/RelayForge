import { deliver } from './providers.mjs';
import { reviewedMailAction } from './attachments.mjs';

function event(r, kind, message, now) {
  const { node, action } = r.review;
  r.events.push({ node, type: action.type, kind, message, at: now, attempt: 1 });
}
function transition(r, status, message, now) {
  r.steps[r.review.node].status = r.status = status;
  event(r, status, message, now);
  return r;
}
export function decideWrite(r, decision, binding, now = Date.now()) {
  if (!r?.review) throw Error('No pending action');
  if (r.status === 'uncertain') {
    if (decision === 'confirmed')
      return finish(r, { status: 'succeeded', receipt: 'Manually confirmed' }, now);
    if (decision === 'abandon')
      return transition(r, 'failed', 'Operator closed uncertain action without replay', now);
  } else if (r.status === 'waiting_review') {
    if (decision === 'decline') return transition(r, 'failed', 'Operator declined write', now);
    if (decision === 'approve') {
      if (!binding) throw Error('Connect this provider first');
      r.review.binding = binding;
      r.review.approvedAt = now;
      return transition(r, 'authorized', 'Local operator approved connection ' + binding.slice(0, 8), now);
    }
  }
  throw Error('Action is no longer awaiting that decision');
}
function finish(r, result, now) {
  if (result.status === 'succeeded') {
    const { node, action } = r.review;
    r.steps[node].status = 'succeeded';
    r.steps[node].receipt = result.receipt;
    r.steps[node].output.values.push(action.type + ' receipt: ' + result.receipt);
    if(action.type==='gmail')r.steps[node].delivery={status:'accepted_unverified',reason:'Gmail accepted the submission; final delivery is not confirmed.',checkedAt:now};
    event(r, 'succeeded', (action.type==='gmail'?'Gmail accepted · ':'Write confirmed · ') + result.receipt, now);
    delete r.review;
    r.status = 'queued';
    r.due = 0;
    return r;
  }
  if (result.status === 'failed')
    return transition(r, 'failed', 'Write rejected. Check grant and destination.', now);
  return transition(r, 'uncertain', 'Check the provider before resolving. No automatic resend.', now);
}

// Reserve the write durably before contacting a provider. Never replay an ambiguous delivery.
export function dispatcher({
  db,
  tx,
  findDag,
  saveDag,
  store,
  send = deliver,
  allowMail = async()=>false,
  preflight = allowMail,
  owns = async () => true,
  clock = Date.now,
}) {
  const next = db.prepare(
    "SELECT state FROM dag_runs WHERE json_extract(state,'$.status')='authorized' ORDER BY created LIMIT 1",
  );
  const expired = db.prepare(
    "SELECT state FROM dag_runs WHERE json_extract(state,'$.status')='dispatching' AND json_extract(state,'$.review.deadline')<=?",
  );
  let busy = false;
  return async function tick(now = Date.now()) {
    if (busy) return;
    busy = true;
    try {
      const row = await tx(async () => {
        if (!(await owns())) return;
        for (const x of await expired.all(now)) {
          const r=JSON.parse(x.state);
          await db.prepare("UPDATE rf_effects SET status='uncertain',updated=? WHERE item=?").run(now,r.id+':'+r.review.node);
          await saveDag(finish(r, { status: 'uncertain' }, now));
        }
        return next.get();
      });
      if (!row) return;
      const snapshot = JSON.parse(row.state),
        { id, review } = snapshot;
      const { action, binding, node } = review;
      let token;
      try {
        if(!snapshot.mail||await preflight(snapshot))token = await store.access(action.type, binding);
      } catch {}
      const claimed = await tx(async () => {
        if (!(await owns())) return false;
        now = await clock();
        const r = await findDag(id);
        if (r.status !== 'authorized' || JSON.stringify(r.review) !== JSON.stringify(review)) return false;
        const n = r.graph.nodes.find((n) => n.id === node);
        if (
          !token ||
          binding !== (await store.binding(action.type)) ||
          (r.mail && (binding!==r.mail.binding || !await allowMail(r))) ||
          JSON.stringify(reviewedMailAction(n,r.steps[node].output,r.mail)) !== JSON.stringify(action) ||
          now - review.approvedAt > 600000
        ) {
          await saveDag(
            transition(r, 'failed', 'Grant unavailable or approval expired. No request sent.', now),
          );
          return false;
        }
        const reserved=await db.prepare('INSERT INTO rf_effects VALUES(?,?,?,?,?) ON CONFLICT(item) DO NOTHING')
          .run(id+':'+node,id,node,'dispatching',now);
        if(!reserved.changes){
          await saveDag(transition(r,'uncertain','Prior reservation found. Check provider without replay.',now));
          return false;
        }
        r.review.deadline = now + 60000;
        await saveDag(transition(r, 'dispatching', 'Dispatch reserved', now));
        return true;
      });
      if (!claimed) return;
      let result;
      try {
        result = await send(action, token);
      } catch {
        result = { status: 'uncertain' };
      }
      await tx(async () => {
        const r = await findDag(id);
        if (r.status === 'dispatching' && r.review.node===node) {
          const at=await clock();
          const outcome=['succeeded','failed'].includes(result?.status)?result:{status:'uncertain'};
          await db.prepare('UPDATE rf_effects SET status=?,updated=? WHERE item=?').run(outcome.status,at,id+':'+node);
          await saveDag(finish(r, outcome, at));
        }
      });
    } finally {
      busy = false;
    }
  };
}
