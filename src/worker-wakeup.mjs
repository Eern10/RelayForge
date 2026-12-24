// IPC carries a hint only. All work still goes through authenticated lease claims.
const ready = 'relayforge:work-ready';
const sending = new WeakSet();

export function notifyWorkers(workers) {
  for (const child of workers) {
    if (!child.connected || sending.has(child)) continue;
    sending.add(child);
    // Delivery can race with exit. Drop the hint on failure and rely on polling.
    child.send(ready, () => sending.delete(child));
  }
}

export function idleWait(channel) {
  let pending = false;
  let resume;
  channel.on('message', message => {
    if (message !== ready) return;
    if (resume) resume();
    else pending = true;
  });
  return function wait(ms) {
    // Coalesce hints that arrived while an empty claim was in flight.
    if (pending) {
      pending = false;
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const timer = setTimeout(finish, ms);
      function finish() {
        clearTimeout(timer);
        resume = undefined;
        resolve();
      }
      resume = finish;
    });
  };
}
