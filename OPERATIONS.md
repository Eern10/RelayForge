# RelayForge 0.8 operations

## Deployment status

The upgraded editor and live monitor are running locally with SQLite. No remote cluster or production traffic was available in this workspace. The Kubernetes profile was rendered and schema-validated. The image was not built or pushed, the resources were not applied to a live API server, and the PostgreSQL operator has not been exercised on real nodes.

Open [Live monitor](http://127.0.0.1:4173/#monitor) for current data. It refreshes every five seconds. Starts and their current status are grouped by start minute for the last 30 minute buckets, including the current partial minute. Active counts and oldest open work cover all history. Worker heartbeats stay visible for 45 seconds. A stale-data warning appears after an unsuccessful refresh. The database probe measures the application query, not end-user latency. Serving instance and election term refer to the replica handling this request.

## Validation on one Mac

| Experiment | Observed result |
|---|---|
| PostgreSQL primary failure, two local database processes | 40 of 40 synthetic checks completed in each of two drills. All 12 accepted before the crash were retained in each drill. |
| Time from crash command to local promotion | 127 ms and 134 ms |
| Time from crash command to next accepted write | 179 ms and 193 ms |
| Coordinator failure under synthetic load | 1,000 of 1,000 completed with 32 concurrent submitters, two coordinator processes and four mTLS workers |
| Observed coordinator takeover | 3.558 seconds |
| Submission p50 / p95 / p99 | 200 / 328 / 414 ms |
| End-to-end batch | 13.844 seconds, 72.23 workflows per second |
| Recovery checks | No duplicate completions observed. Replayed keys deduplicated. Resumed leader stayed fenced. One overdue schedule produced one catch-up run. |
| Regression suite | 33 tests passed |
| Deployment validation | 8 resources passed kubeconform with Kubernetes 1.33, CloudNativePG 1.31.0 and Prometheus Operator 0.96.0 schemas |

The database drill uses PostgreSQL 17.12 with synchronous streaming, loopback TLS, an isolated TCP proxy and the app's production authentication settings. A local watcher waits for the exact primary child process to exit before promoting the standby and switching the proxy. It never promotes on an ambiguous network failure. The promoted instance had no second standby. The application process stayed running. This drill bypasses Kubernetes detection, quorum, DNS, endpoint propagation and node fencing. Do not use its timings as a production recovery objective. Never run this watcher against a production cluster.

The separate load test uses synthetic tasks and directs remaining submissions to the survivor. No user requests, OAuth clients, live provider writes, gateway routing or production data were used. Raw results are in deploy/results/v08.

## Deploying the CloudNativePG profile

Use a **new, dedicated namespace and empty application database**. This procedure does not move the local workspace. Do not switch an existing external PostgreSQL deployment to this profile without a separate migration and cutover. The older external-database option remains in CLUSTER.md.

1. Provision at least three eligible schedulable nodes, a default persistent storage class supporting three 20 GiB volumes, a compatible CloudNativePG operator, kubectl, standalone kustomize and a private registry. Apply your namespace network policies. Configure encrypted storage, WAL archiving, backups, and a tested restore path separately. Automatic promotion does not replace backups.
2. Build the Dockerfile with the package lock, scan the image, publish to your registry and obtain its immutable digest. Configure the HTTPS ingress with the exact RELAY_PUBLIC_ORIGIN. Preserve the Host and Origin headers. Forward editor traffic to Service relayforge port 4173, keep port 4443 private for worker mTLS and block public access to /metrics. Enforce authentication at the gateway and use encrypted transport inside the cluster.
3. Provision secrets with your secret manager. Every application credential must be distinct. Use random values of at least 32 characters, and exactly 64 hex digits for the vault key. Never copy the coordinator secrets to workers.

| Secret | Contents |
|---|---|
| relayforge-coordinator | RELAY_PUBLIC_ORIGIN, RELAY_ADMIN_PASSWORD, RELAY_WEBHOOK_TOKEN, RELAY_VAULT_KEY, optional OAuth client settings, RELAY_METRICS_TOKEN and RELAY_CANARY_TOKEN. Omit RELAY_PG_URL when using this profile. |
| relayforge-worker | RELAY_WORKER_TOKEN, optional RELAY_GITHUB_TOKEN |
| relayforge-server-tls | ca.crt, tls.crt and tls.key. Server certificate includes DNS name relayforge |
| relayforge-worker-tls | ca.crt, tls.crt and tls.key from the worker CA |
| relayforge-metrics | token must match RELAY_METRICS_TOKEN. Needed only for the optional ServiceMonitor. |

The operator supplies relayforge-db-app and relayforge-db-ca. The coordinator targets relayforge-db-rw and checks that the connection is writable before reporting ready. The profile uses three PostgreSQL instances on separate hosts, quorum-based failover checks and one required synchronous acknowledgement. Loss of sufficient replicas can block writes. The configured failover delay is ten seconds, before other detection and recovery time. Test a controlled switchover, node loss, certificate rotation and backup restore in staging. Verify the operator-selected PostgreSQL image version before applying.

4. Set the deployment variables in your shell and run the server-side check. Use npm run deploy -- apply only for an approved environment. The check requires node and CRD read permissions. Verification uses kubectl exec to query health without printing credentials.

```sh
export RELAY_CONTEXT=your-context
export RELAY_NAMESPACE=your-namespace
export RELAY_IMAGE=your-registry/relayforge@sha256:REPLACE_WITH_REAL_DIGEST
npm run deploy -- check
npm run deploy -- apply
```

The apply command provisions the database first, waits for readiness, rolls out two coordinators and four workers, checks distinct node placement and checks the elected coordinator and worker count. A failed check stops the script without deleting state. Inspect events and rollout history before retrying. Roll back application images using the last approved digest while preserving the database. Never delete the PostgreSQL Cluster as a routine rollback.

## Prometheus monitoring

Set RELAY_METRICS_TOKEN, install the Prometheus Operator CRDs and configure discovery labels for your Prometheus instance. Use the following commands in the same context. Restrict metrics traffic to your scraper and protect bearer credentials in transit. Configure an Alertmanager receiver independently.

```sh
kubectl --context "$RELAY_CONTEXT" -n "$RELAY_NAMESPACE" apply --dry-run=server -f deploy/monitoring.yaml
kubectl --context "$RELAY_CONTEXT" -n "$RELAY_NAMESPACE" apply -f deploy/monitoring.yaml
```

Verify both coordinator targets and test notification routing. The metrics cover leadership, worker count, queue capacity, failure counts, database probes and uncertain deliveries. When replication details are hidden by PostgreSQL permissions the replica gauge is omitted. Use the operator's own monitoring for independent database visibility. No admin password or webhook token grants access to /metrics.

## Traffic checks

Canaries are disabled until a dedicated RELAY_CANARY_TOKEN is set. Supply the same token to the authorized client through its environment. Each check creates a real, retained run with a fixed trigger, transform, text-statistics task and merge. It never invokes the published graph or a provider. This checks service availability, not application-specific production traffic.

```sh
export RELAY_CANARY_ORIGIN=https://approved-host.example
export RELAY_CANARY_COUNT=10
export RELAY_CANARY_INTERVAL_MS=2000
npm run canary
```

Run only within an authorized traffic window. The client allows one in flight, 1–120 submissions, at least one second between starts and a 30-second completion deadline per check. Polling adds read requests. It stops on the first error, including admission refusal at 75% of capacity. Do not replay customer payloads or test provider writes.

For a local PostgreSQL recovery drill, set PG_BIN to the directory containing initdb, postgres and pg_ctl, install OpenSSL and run npm run db-drill as a non-root user. The script creates temporary databases and removes them after the drill. For synthetic coordinator load, use a disposable local PostgreSQL server with CREATEDB privileges and set RELAY_TEST_PG_URL, RUNS=1000 and CONCURRENCY=32 before npm run load.
