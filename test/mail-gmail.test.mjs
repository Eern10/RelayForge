import test from "node:test";
import assert from "node:assert/strict";
import {
  gmail,
  inspectFile,
  pollPage,
  applyStatus,
  parseThread,
} from "../src/mail-gmail.mjs";
import { config } from "../src/providers.mjs";
test("read and modify use independent bindings, bounded retries and no write replay", async () => {
  const env = {
    GOOGLE_READ_CLIENT_ID: "r",
    GOOGLE_READ_CLIENT_SECRET: "a",
    GOOGLE_LABELS_CLIENT_ID: "l",
    GOOGLE_LABELS_CLIENT_SECRET: "b",
  };
  assert.match(config("gmail_read", env).scope, /readonly$/);
  assert.match(config("gmail_labels", env).scope, /modify$/);
  assert.throws(() => config("gmail_read", { ...env, GOOGLE_CLIENT_ID: "r" }));
  for (const status of [401, 403, 429, 500, 503, 0]) {
    let n = 0;
    const api = gmail(
      "fixture",
      async () => {
        n++;
        if (!status) throw Error("timeout");
        return new Response(null, { status });
      },
      async () => {},
    );
    await assert.rejects(api("profile"));
    assert.equal(n, [401, 403].includes(status) ? 1 : 3);
    n = 0;
    await assert.rejects(api("messages/abc/modify", {}, {}));
    assert.equal(n, 1);
  }
});
test("bounded attachment inspection refuses executables before download and active documents", async () => {
  for (const [filename, content, risk] of [
    ["a.exe", "MZ123456789012", true],
    ["a.pdf", "%PDF-1.5 /JavaScript %%EOF", true],
    ["a.pdf", "%PDF-1.5\n%%EOF", false],
    ["a.pdf", "MZ123456789012", true],
  ]) {
    let calls = 0;
    const r = await inspectFile(
      {
        filename,
        mimeType: "application/pdf",
        body: { size: content.length, attachmentId: "a" },
      },
      async () => {
        calls++;
        return { data: Buffer.from(content).toString("base64url") };
      },
    );
    assert.equal(r.risk, risk);
    assert.equal(calls, filename === "a.exe" ? 0 : 1);
  }
});
test("dedicated label, history page, MIME provenance, stale cursor and approved status only", async () => {
  const label = "Label_7",
    m = {
      id: "1",
      threadId: "a",
      internalDate: "123",
      labelIds: [label],
      payload: {
        headers: [{ name: "From", value: "a@example.org" }],
        mimeType: "text/plain",
        body: { data: "SGVsbG8" },
      },
    };
  let n = 0;
  const api = async (path, q, write) => {
    if (path === "profile") return { historyId: "5" };
    if (path === "messages") {
      assert.equal(q.labelIds, label);
      return {
        messages: [m, m],
        nextPageToken: q.pageToken ? undefined : "page",
      };
    }
    if (path === "history")
      return { history: [{ messagesAdded: [{ message: m }] }], historyId: "8" };
    if (path === "threads/a") return { id: "a", messages: [m] };
    if (path === "labels")
      return {
        labels: [{ name: "RelayForge/Urgent", id: label, type: "user" }],
      };
    assert.deepEqual(write, { addLabelIds: [label] });
    return { id: "1" };
  };
  let c = {};
  for (let i = 0; i < 3; i++)
    c = await pollPage(
      api,
      c,
      async (t) => {
        n++;
        assert.equal(t.messages[0].body, "Hello");
      },
      label,
    );
  assert.equal(n, 3);
  assert.equal(c.history, "8");
  await assert.rejects(pollPage(api, {}, () => {}, "INBOX"));
  assert.equal(
    (
      await pollPage(
        async () => {
          throw { status: 404 };
        },
        c,
        () => {},
        label,
      )
    ).reset,
    true,
  );
  await assert.rejects(applyStatus(api, "1", "RelayForge/Urgent", false));
  assert.equal(
    (await applyStatus(api, "1", "RelayForge/Urgent", true)).id,
    "1",
  );
  m.payload.headers.push({
    name: "Authentication-Results",
    value: "dmarc=fail",
  });
  assert.ok((await parseThread({ id: "a", messages: [m] }, api)).risk);
});

test('read callback requires the dedicated account and label, preserves the send binding',async t=>{
 const {database}=await import('../src/database.mjs');
 const {vault}=await import('../src/providers.mjs');
 const {beginOAuth}=await import('../src/oauth.mjs');
 const {db}=await database({RELAY_DB:':memory:'});t.after(()=>db.close());
 const env={RELAY_VAULT_KEY:'12'.repeat(32),GOOGLE_READ_CLIENT_ID:'reader',GOOGLE_READ_CLIENT_SECRET:'mock',RELAY_MAIL_ACCOUNT:'test@example.invalid',RELAY_MAIL_LABEL:'Label_123'};
 const store=await vault(db,env);
 const original=await store.connect('gmail',{access:'fixture'});
 for(const mismatch of ['profile','label','scope','none','missing','named']){
 if(['missing','named'].includes(mismatch)){
   delete env.RELAY_MAIL_LABEL;
   env.RELAY_MAIL_LABEL_NAME='RelayForge/Pilot';
 }
 const request=async url=>{
 if(String(url).includes('/labels?'))return Response.json({labels:[{id:'Label_999',type:'user',name:'RelayForge/Pilot2'},...(mismatch==='named'?[{id:'Label_456',type:'user',name:'RelayForge/Pilot'}]:[])]});
 if(String(url).endsWith('/profile'))return Response.json({emailAddress:mismatch==='profile'?'other@example.invalid':env.RELAY_MAIL_ACCOUNT});
 if(String(url).endsWith('/labels/Label_123'))return Response.json({type:mismatch==='label'?'system':'user',id:'Label_123'});
 return Response.json({access_token:'mock',expires_in:3600,scope:config('gmail_read',env).scope+(mismatch==='scope'?' other':'')})
 };
 const auth=await beginOAuth('gmail_read',store,{env,request,port:0,ttl:3000});
 const state=new URL(auth.url).searchParams.get('state');
 await fetch('http://127.0.0.1:'+auth.port+'/oauth/callback?code=unit&state='+state);
 assert.equal(await auth.done,['none','named'].includes(mismatch)?'connected':'failed');
 if(mismatch==='missing')assert.equal(await store.pilotLabel(),'Label_123');
 if(mismatch==='named')assert.equal(await store.pilotLabel(),'Label_456');
 assert.equal(await store.binding('gmail'),original)
 }
})

test("failed Gmail responses release their bodies before bounded retry", async () => {
  let calls = 0, releases = 0;
  const api = gmail("fixture", async () => {
    calls++;
    if (calls === 3) return Response.json({ emailAddress: "fixture@example.invalid" });
    return new Response(new ReadableStream({ cancel() { releases++; } }), { status: 503 });
  }, async () => {});
  assert.deepEqual(await api("profile"), { emailAddress: "fixture@example.invalid" });
  assert.equal(calls, 3);
  assert.equal(releases, 2);
});
