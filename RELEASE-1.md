# RelayForge 1.0

[Historical public workflow lab (ChatGPT-hosted prototype)](https://relayforge-flow-lab.ornatedingo32.chatgpt.site/) · [Private studio on this Mac](http://127.0.0.1:4173/) · [Local monitor](http://127.0.0.1:4173/#monitor)

At this historical release, the public site used a provider subdomain. This link is not the current local Command Centre or a verified current deployment. It serves four static files from community/dist. Visitors can configure a ticket route, simulate a timeout, approve or decline, inspect the log and export the workflow as JSON. Each browser runs the shared DAG engine. Refreshing clears the simulation. Live credentials, OAuth callbacks, provider writes, workflow history and database access stay in the private studio. Keep the two origins separate.

## Verification

- 43 project tests passed. The public engine must match public/dag.mjs byte for byte.
- The live site passed 12 anonymous HTTPS requests in three rounds. Median latency was 74.5 ms and maximum latency was 381 ms from this Mac. The check verifies the page through the end of the main content and exact CSS and JavaScript bytes. Chrome exercised approval, simulated retry, decline, mobile width and export.
- Local coordinator drill with two coordinators and four workers completed 200 synthetic runs at concurrency 12. No failures or duplicate completions. Leadership changed in 3.105 seconds.
- Local PostgreSQL synchronous replication drill completed 40 runs with zero missing. Test-driven promotion took 125 ms. The app resumed in 180 ms without restart. This drill does not test CloudNativePG election.
- Six self-hosted resources and ten AWS profile and monitoring resources passed schema validation. No Kubernetes API was contacted for deployment. No production backend load or external provider writes were tested.

## VS Code

Set RELAY_PUBLIC_LAB_ORIGIN to the verified HTTPS origin of the intended public lab, then run `npm run public:check`. The bounded smoke test reads assets and runs synthetic approval scenarios; it never sends provider writes. No new public origin has been verified. **RelayForge · Offline three-host plan** regenerates .local/hosts-preview.yaml using the digest in .local/image.json. To rebuild from source, start the local registry and run the Linux image build first. The registry listens on loopback only.

## Future deployment on existing infrastructure

The offline preview pins the Linux amd64 image to a reserved invalid registry address and requests a storage class named relayforge-local. Keep this preview offline. There is no cluster attached. Before rollout, arrange three schedulable Linux amd64 hosts, an existing registry, CloudNativePG, three independent 20 GiB volumes using that class, tested backups, TLS and the secrets in [Operations](OPERATIONS.md). Confirm there are no metered resources. Transfer the image to the accessible registry and verify the remote digest. Replace the registry placeholder in a separate deployment copy. Use server-side dry run and verify storage placement before applying. The generic deploy command renders its own manifests and can use the cluster default storage class.

The plan uses an internal Service, two coordinators, four workers, disruption budgets and three PostgreSQL instances with required anti-affinity. Confirm actual host separation and application health before any canary. Follow [Operations](OPERATIONS.md) for monitoring and bounded traffic checks. Keep the public site separate from administrative endpoints. The AWS plan remains an offline alternative.
