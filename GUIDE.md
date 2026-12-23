# RelayForge 0.6 • Read integrations

## Try the live workflow

1. Open the Workflow builder and choose **Repository monitor**. This loads a draft. It leaves existing saved versions and active triggers alone.
2. Select GitHub repository or npm package to change the public targets. Select AI agent to edit its instructions. The default example reads n8n-io/n8n and the n8n package.
3. **Save workflow** and **Run saved graph**. The trace shows the worker name, repository metrics, npm version and model response. Compare the answer to the source values. The model can make mistakes. Preview stops before dispatching live work.
4. For recurring runs, pick the priority and interval, then **Set schedule**. This immediately arms one persisted interval against the saved version. It runs every 1–10,080 whole minutes while the coordinator is running. Missed ticks collapse into one catch-up run. Updating the draft or publishing the webhook leaves the scheduled version unchanged. Set the schedule again to replace it. **Stop schedule** prevents future ticks. Existing runs continue.
5. For event-driven execution use **Publish** separately. The webhook instructions in the builder show the required event key. Neither publishing nor scheduling is necessary for a manual run.

## Credentials and model

Public reads work without a key, subject to provider limits. For authenticated GitHub reads, use a fine-grained token restricted to needed repositories and read-only metadata. On the worker Mac run these commands separately as needed.

```sh
npm run credential -- set
npm run credential -- status
npm run credential -- delete
```

Set prompts without echo and also replaces an existing token. The Keychain service is RelayForge.GitHub with account relayforge. macOS may prompt to allow access by its security utility. Select **Worker GitHub token** on the GitHub node and save. Workers also accept RELAY_GITHUB_TOKEN from a process secret manager, which overrides Keychain. Configure all trusted workers consistently. Remove any environment override and restart workers to revoke that source. Never put secrets into labels, prompts or workflow JSON.

GitHub reads use a fixed HTTPS host, reject redirects and return selected metrics. npm reads are public. Results, including private repository names and metrics, are retained unencrypted in local run history. Protect the database and backups. No third-party model API key is required.

On this Mac the agent is built. On a fresh compatible Mac with macOS 26, Swift tools and Apple Intelligence enabled, run `npm run agent` before starting the worker. The model can inspect up to 4,800 characters of upstream evidence through a read-only tool. It has no approval, shell or write tools. A connected AI worker indicates the binary is present. Model availability is checked during execution.

## Worker deployment

`npm start` launches the loopback coordinator and two worker processes. Each worker handles one live task at a time. Different runs can execute concurrently. A single graph advances one step at a time. Worker claims expire after 120 seconds. Expired work and transient errors can be retried up to three total claims. Late completions are rejected. External reads may repeat. Pending jobs wait for a compatible worker.

For remote workers, OAuth and live actions see [LIVE.md](LIVE.md).
