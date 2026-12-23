// Called inside the server's write transaction for saves, publishing and delivery.
export async function workflowStore(db, initialGraph) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS revisions (
      id INTEGER PRIMARY KEY, created INTEGER NOT NULL, graph TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deliveries (
      event TEXT PRIMARY KEY, run TEXT NOT NULL
    );
  `);
  const latest = db.prepare('SELECT * FROM revisions ORDER BY id DESC LIMIT 1');
  const insert = db.prepare('INSERT INTO revisions(created,graph) VALUES(?,?)');
  if (!(await latest.get())) await insert.run(Date.now(), JSON.stringify(initialGraph));

  async function read(id) {
    const row = await (id === undefined
      ? latest.get()
      : db.prepare('SELECT * FROM revisions WHERE id=?').get(id));
    if (!row) throw Error('Version not found');
    return { ...row, graph: JSON.parse(row.graph) };
  }
  async function check(base) {
    const head = await latest.get();
    if (base !== head.id) throw Error('Workflow changed. Reload before continuing.');
    return head;
  }
  return {
    read,
    history: () => db.prepare('SELECT id,created FROM revisions ORDER BY id DESC LIMIT 50').all(),
    async save(graph, base) {
      const head = await check(base);
      const encoded = JSON.stringify(graph);
      if (head.graph !== encoded) await insert.run(Date.now(), encoded);
      return read();
    },
    check,
    prior: async (event) => (await db.prepare('SELECT run FROM deliveries WHERE event=?').get(event))?.run,
    remember: (event, run) => db.prepare('INSERT INTO deliveries VALUES(?,?)').run(event, run),
  };
}
