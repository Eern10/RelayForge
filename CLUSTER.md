# RelayForge 0.8 • External PostgreSQL profile

The existing Mac workspace uses SQLite with two local workers. Cluster mode uses PostgreSQL. Never share a SQLite file across hosts. The two modes use separate data stores.

## Operating model

Two or more coordinator instances accept API requests and worker calls behind stable services. They share one logical PostgreSQL writer. The scheduler renews a three-second lease using the database clock. An expired lease can be acquired by another coordinator, incrementing the election term. The election and graph advances share a transaction. A stale coordinator must acquire leadership again before scheduling. The delivery dispatcher checks ownership before reserving a provider write. External provider requests run outside the transaction.

Short state transitions are serialized by a transaction-scoped PostgreSQL advisory lock. This bounds throughput, especially when the database is far away. The coordinator advances batches of up to 32 runs. Workers claim tasks with per-job lease tokens, renew every 30 seconds and lose their claim after 120 seconds without renewal. A lost claim response can delay recovery until that deadline. Remote work can repeat. A provider timeout or a crash after reserving a write requires reconciliation in the review CLI. The lease interval is not a takeover SLA.

Use one dedicated database per deployment on a managed HA PostgreSQL service with a single writable endpoint. Require TLS, automated backups, point-in-time recovery and appropriate failover durability. Size the connection budget for up to 12 connections per coordinator plus rolling updates and administration. Grant table, index and sequence creation in a private schema. The application does not elect or replicate PostgreSQL servers. Loss of the database blocks new work.

## Local development

Use Node 24+ and run `npm ci`, `npm test`, then `npm start`. The default editor is at http://127.0.0.1:4173. Leave RELAY_PG_URL unset to keep using your SQLite workspace. The new **Text statistics** node sends up to 24 KB of upstream values to a worker and returns word, line and character counts. Use it for checks without contacting external providers.

## Migration from 0.6

1. Stop incoming traffic, disable schedules, drain work and stop the old coordinator. Reconcile every in-flight provider action. Use SQLite's online backup command to create a consistent backup and run an integrity check. Keep the old vault key separate.
2. Before starting any coordinator, provision an empty PostgreSQL database. Set RELAY_PG_URL to a PostgreSQL connection URL with URL-encoded credentials and no query options. Supply RELAY_PG_CA as a file path if using a private CA. Supply the original RELAY_VAULT_KEY if moving OAuth grants.
3. Run `npm run migrate -- /absolute/path/to/backup.sqlite` in the matching checkout. It copies revisions, preferences, webhook delivery keys, both run histories and sealed OAuth grants in one transaction. It refuses existing application tables and active DAG runs. Scheduling and webhook publication are reset to off. No worker leases are transferred.
4. Verify record counts, approvals and the editor before enabling triggers. Keep only one environment accepting events. If rolling back after writes, freeze traffic and reconcile any changes first. Restoring a previous database blindly can replay external effects.

## Kubernetes deployment

Target at least two schedulable nodes. The supplied manifest uses hostname spread constraints, two coordinator replicas, four worker replicas, disruption budgets and a private ClusterIP service. It requires operator-provided secrets, a private registry and an HTTPS gateway. It does not create a public ingress.

1. Build and scan the image from the repository root. Use a controlled registry, pin the deployed image to the verified digest and replace both example image references in deploy/cluster.yaml. The Docker build context excludes .env, SQLite and local binaries.

```sh
docker build -t registry.example.com/relayforge:0.8.0 .
```

2. In an isolated namespace, provision the following Kubernetes Secrets through your secret manager. Do not commit them.

| Secret | Required keys |
|---|---|
| relayforge-coordinator | RELAY_PG_URL, RELAY_PUBLIC_ORIGIN, RELAY_ADMIN_PASSWORD, RELAY_WEBHOOK_TOKEN, RELAY_VAULT_KEY, plus provider client IDs and secrets as needed |
| relayforge-worker | RELAY_WORKER_TOKEN and optional RELAY_GITHUB_TOKEN for GitHub reads |
| relayforge-pg-ca | ca.crt for the database |
| relayforge-server-tls | ca.crt, tls.crt and tls.key for the mTLS server. Include the DNS name relayforge in the certificate SAN |
| relayforge-worker-tls | ca.crt, tls.crt and tls.key for mTLS client authentication |

Use separate random credentials of at least 32 characters for administrator, webhook and worker access. The vault key must be 64 hexadecimal characters. Use the same vault key on every coordinator. Use a dedicated worker CA. The sample shares one worker certificate across replicas. For independent revocation, issue per-workload certificates using your cluster's identity tooling and roll pods on rotation. Keep coordinator credentials off worker hosts.

3. Set RELAY_PUBLIC_ORIGIN to the exact HTTPS editor origin without a trailing slash. Terminate HTTPS at a trusted gateway, preserve Host and Origin and forward only authenticated editor and webhook traffic to port 4173. Restrict plaintext traffic to the gateway path with network policy and use an encrypted service mesh where needed. Ensure probes can reach /livez and /readyz. Restrict 4443 to workers. Restrict database access to coordinators and trusted administration jobs. Do not expose either service port directly to the internet.

4. Validate and roll out in staging first. The commands assume the prerequisite namespace and secrets already exist.

```sh
kubectl -n relayforge apply --dry-run=server -f deploy/cluster.yaml
kubectl -n relayforge apply -f deploy/cluster.yaml
kubectl -n relayforge rollout status deployment/relayforge-coordinator
kubectl -n relayforge rollout status deployment/relayforge-worker
kubectl -n relayforge get pods -o wide
```

5. Verify placement across hosts, readiness, both coordinator terms and four distinct worker registrations. The editor uses Basic username operator and RELAY_ADMIN_PASSWORD. Protect it with your organization's access gateway. Use a distinct bearer token for the admissions webhook. Send a stable Idempotency-Key when retrying webhooks. Do not automatically retry arbitrary POST requests. For approval and OAuth, run the matching CLI from a trusted operator host connected to the same PostgreSQL endpoint with the same vault key. Use the callback procedure in LIVE.md. Linux workers do not provide Apple Intelligence. Attach a compatible Mac worker when needed.

## Multi-host workers without Kubernetes

Run coordinators under a supervisor on separate hosts behind an HTTPS load balancer. Use the same PostgreSQL, production secrets and origin settings as above. Configure RELAY_CLUSTER=1, NODE_ENV=production, RELAY_WORKERS=0, RELAY_TLS_HOST on a private interface, RELAY_TLS_PORT=4443 and the matching CA, certificate and key paths. Terminate worker TLS only at each coordinator or use a TCP passthrough load balancer. Each worker reads exported process variables directly.

```sh
export RELAY_COORDINATOR=https://coordinator-a.example:4443,https://coordinator-b.example:4443
export RELAY_CA=/run/relay/ca.crt
export RELAY_CERT=/run/relay/client.crt
export RELAY_KEY=/run/relay/client.key
npm run worker
```

Provision RELAY_WORKER_TOKEN separately before starting. A worker switches to the next endpoint after an RPC failure. A stable service address is preferred for rolling replacements. Use the reverse endpoint order on some hosts to distribute steady-state traffic.

## Monitoring, drills and release gates

- /livez checks the process. /readyz checks database reachability and draining. Authenticated /api/health shows the instance UUID, backend, leadership, election term, registered workers, run counts and capacity. Worker presence ages out after 45 seconds. Check each replica independently for leadership.
- Alert on sustained absence of an elected leader, rapid term changes, zero compatible workers, readiness failures, uncertain writes, high active counts and database capacity. The default active-run limit is 500. At capacity DAG admissions return 429, and missed schedules coalesce. Plan retention for history and webhook keys.
- Use `npm run load` only with RELAY_TEST_PG_URL pointing to a disposable local PostgreSQL administrator database with CREATEDB privileges and OpenSSL available. It creates and removes a random test database and temporary certificates. RUNS defaults to 200 and CONCURRENCY to 12. The benchmark kills its own child processes. It never targets the configured editor or an external provider.
- Before production, check the target cluster with a real node drain, blocked network path, coordinator restart, certificate rotation, database failover, backup restore and sandbox provider writes. Validate latency and error budgets with representative payloads. The local results in LOAD-REPORT.md do not certify a production environment.
