# RelayForge 0.7 • Live actions and operations

## First run

Use Node.js 24+ in the RelayForge project. Run `npm test` and `npm start`, then open http://127.0.0.1:4173. The installed workspace already has a private .env with a generated vault key. A fresh checkout needs a copy of .env.example with owner-only permissions and a new 64-character hexadecimal RELAY_VAULT_KEY, generated with `openssl rand -hex 32`. Keep the key outside version control and back it up separately from SQLite. Losing it requires reconnecting accounts.

Choose **Send Gmail**, **Post to Slack** or **Append Sheets row** in the node picker. Choose **New write workflow** to load a two-node draft. This leaves the previous version intact. You can also add these nodes to an existing graph. Configure the destination and content, save, then run. A write can be staged without credentials. It cannot be approved until a connection exists.

- Gmail accepts one address, a subject and a plain-text body. The connected account sends the message.
- Slack accepts a public channel ID beginning with C. Invite the app to the channel first.
- Sheets accepts a spreadsheet ID, a simple A1 range such as Sheet1!A:C and one row such as `["Ready",42,true]`. Values are appended as RAW. The account must have edit access.

Payloads are fixed in the saved graph. Agent text and webhook inputs cannot silently change the destination or the message. Preview never performs writes.

## Connect accounts

For the 1.2 guided setup and the optional Slack localhost user flow see [OAUTH.md](OAUTH.md). The Slack procedure below describes the HTTPS bot option.

Edit the local .env in VS Code. Keep real secrets out of .env.example, prompts, workflow fields and chat. Restart the coordinator after changing environment settings. Run connection commands from the same project with the same database and secret configuration. Open the printed authorization link yourself. Each link expires after five minutes. Run only one connection command at a time.

**Google** • Enable the Gmail and Sheets APIs in Google Cloud, configure the consent screen and create a web application OAuth client. Register exactly http://127.0.0.1:4175/oauth/callback and set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Use a test user if the consent screen is in testing. Connect each grant separately.

```sh
npm run connect -- gmail
npm run connect -- sheets
```

Gmail requests gmail.send. Sheets requests spreadsheets, which permits editing spreadsheets accessible to the account. Use a dedicated account with only the necessary documents. The application implements append only. See [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Gmail sending](https://developers.google.com/workspace/gmail/api/guides/sending) and [Sheets append](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append).

**Slack** • Create a Slack app, add the chat:write bot scope and configure SLACK_CLIENT_ID and SLACK_CLIENT_SECRET. Set SLACK_REDIRECT_URI to an HTTPS URL you control ending in /oauth/callback. Register the identical URL in Slack. Forward only that callback path to 127.0.0.1:4175 during authorization, with query logging disabled. Keep the editor and worker ports private.

```sh
npm run connect -- slack
```

See [Slack OAuth](https://docs.slack.dev/authentication/installing-with-oauth/), [token rotation](https://docs.slack.dev/authentication/using-token-rotation/) and [chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/).

One connection per service is stored in SQLite using AES-256-GCM with a fresh nonce for each update. Refresh tokens are rotated when returned. The connector prints a short connection identifier. Record which account you used and verify that identifier at review. Disconnect locally with `npm run connect -- gmail disconnect`, substituting the service as needed. Revoke the grant at the provider too. Reconnection invalidates previously authorized but undispatched requests. Already dispatched requests cannot be recalled.

## Review and recovery

Run `npm run review` in a trusted coordinator terminal to list all pending or uncertain writes, including those outside the latest 50 runs shown in the editor. In execution history, **Copy review command** gives the exact command for that run.

```sh
npm run review -- RUN_ID
```

Check the connection ID, recipient, content and node. Non-ASCII characters appear as Unicode escapes in the terminal. Type **approve** to perform the real write, or **decline** to fail the step without sending. Each action requires a new decision, including scheduled runs. The simulated approval button cannot authorize a live write. The trusted operating system account with SQLite access is the operator. No per-person audit identity or dual-control policy is enforced.

An authorized request expires after ten minutes if dispatch has not started. A durable reservation precedes the provider call. After a timeout or interrupted delivery, check Sent Mail, Slack history or the sheet directly. For an uncertain run, **confirmed** records that delivery happened and continues. **abandon** stops the run. Neither option resends. A fresh run can duplicate earlier actions, so verify before rerunning. Do not restore a database containing pending authorizations into a live coordinator without first isolating outbound access and reconciling provider state.

## Worker deployment

The coordinator owns SQLite, OAuth and live writes. Remote workers handle read and model tasks only. The default local worker pool uses two processes over loopback port 4174 with a per-start bearer credential. The editor stays on 4173. For a separate machine provision a private CA, a server certificate matching the coordinator hostname, and a distinct client certificate for each worker. Require TLS 1.3 and restrict network access to worker hosts. Never distribute the coordinator .env, vault key, provider client secrets or SQLite files to remote workers.

1. On the coordinator, configure NODE_ENV=production, unique random RELAY_ADMIN_PASSWORD, RELAY_WEBHOOK_TOKEN and RELAY_WORKER_TOKEN values of at least 32 characters each. Set RELAY_TLS_HOST to the private interface address and RELAY_TLS_PORT to the worker port. RELAY_CA, RELAY_CERT and RELAY_KEY point to CA, server certificate and private key files. Use a process supervisor and persistent local storage. Keep SQLite off shared network filesystems.
2. The editor uses HTTP Basic username **operator** with RELAY_ADMIN_PASSWORD. Keep that connection on loopback or a protected tunnel. Webhook requests require Authorization Bearer with RELAY_WEBHOOK_TOKEN in addition to the event key. Without these settings, local development mode trusts local clients.
3. On each worker install matching source and Node. Export RELAY_COORDINATOR=https://coordinator.example:4443, RELAY_WORKER_TOKEN and the worker's RELAY_CA, RELAY_CERT and RELAY_KEY paths from a secret manager. Run `npm run worker`. This command reads the process environment only. Build the optional model helper locally on supported Macs.
4. GET /api/health reports connected workers, active runs, capacity and counts by state. Alert on zero workers, rising failed or uncertain counts and a growing review backlog. The default active-run cap is 500. RELAY_MAX_ACTIVE changes it. At capacity new DAG submissions return HTTP 429 and scheduled work waits. Leases last 120 seconds, renew every 30 seconds and allow three attempts. Late worker responses are rejected. SIGTERM drains local workers for up to 100 seconds.
5. Back up with SQLite's online backup mechanism, protect backups, monitor disk space and test recovery. Run history, graph fields and pending payloads are plaintext. Use encrypted storage. There is no automated history pruning.

## Deployment boundary

Local SQLite mode has one coordinator. For automatic failover use [PostgreSQL cluster mode](CLUSTER.md). Neither mode guarantees exactly-once provider delivery or multi-tenant isolation. Before production use, test actual OAuth grants in sandbox accounts, provider failures, multi-host networking, certificate revocation, backup restoration and expected peak traffic. Run a supervised pilot first.
