// Only short local admission transactions share a durable commit. No provider
// calls, worker leases, approval decisions or outbox dispatches enter a batch.
export function admissionWriter({ mode, tx, db }) {
  if (mode !== 'sqlite') return tx;
  let batch = [];
  let timer;

  function flush() {
    clearTimeout(timer);
    const entries = batch;
    batch = [];
    tx(async () => {
      const results = [];
      for (const { write } of entries) {
        db.exec('SAVEPOINT admission');
        try {
          results.push({ value: await write() });
        } catch (error) {
          // Storage failures can invalidate the whole transaction. Fail closed.
          if (error.code || error.severity) throw error;
          db.exec('ROLLBACK TO admission');
          results.push({ error });
        }
        db.exec('RELEASE admission');
      }
      return results;
    }).then(results => {
      // Resolve even duplicate-key responses only after COMMIT has succeeded.
      results.forEach((result, i) => {
        if ('error' in result) entries[i].reject(result.error);
        else entries[i].resolve(result.value);
      });
    }, error => {
      for (const entry of entries) entry.reject(error);
    });
  }

  return write => new Promise((resolve, reject) => {
    batch.push({ write, resolve, reject });
    if (batch.length === 1) timer = setTimeout(flush, 3);
    if (batch.length === 8) flush();
  });
}
