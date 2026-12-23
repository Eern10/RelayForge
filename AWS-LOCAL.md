# RelayForge 0.9 • AWS preparation on a $0 budget

[Open the local editor](http://relayforge.localhost:4173/) or [view live monitoring](http://relayforge.localhost:4173/#monitor). Use http://127.0.0.1:4173 if your browser does not support local subdomains. This address works only on the computer running RelayForge. No public DNS record, domain registration, public tunnel or cloud resource was created.

## What is running

The Mac runs the application in SQLite mode, with two local workers. The loopback-only development registry holds a Linux AMD64 image named `127.0.0.1:5509/relayforge:0.9.0`. It can be read or changed by local processes. Do not expose the registry. The image was assembled from a digest-pinned Node base and a clean production dependency install. It passed crane archive and registry validation and a registry restart. It has not been booted on a Linux container runtime.

Open **Terminal → Run Task** in VS Code to find the RelayForge tasks. The server and registry were started already. After restarting the computer, run the first two commands in separate terminals. Run the third in a new terminal for a local deployment check.

```sh
npm start
npm run registry
npm run aws:plan
```

- Run `npm run image` after code changes with the registry running. It can download public packages and the pinned base image without AWS credentials. The archive in .local/relayforge.tar restores the tag after a restart.
- Run `npm test` for the automated suite. Run `npm run db-drill` for two disposable local PostgreSQL instances. Run `RUNS=1000 CONCURRENCY=32 npm run local:load` for the synthetic traffic and coordinator failure test. These use temporary databases and do not submit work to your live editor.
- This workspace includes project-local binaries under .tools. On a new Apple Silicon Mac run `npm ci` and `npm run aws:tools`. Supply PostgreSQL 17 binaries using PG_BIN for the drills if .tools/postgres/bin is absent. For direct CLI use, add the tools in the current terminal with `export PATH="$PWD/.tools/bin:$PATH"`. The installer leaves shell startup files unchanged.

## AWS plan

The proposed deployment uses us-east-1, three private managed node groups in separate availability zones, two coordinators, four workers, CloudNativePG with three instances, encrypted gp3 storage, a private Kubernetes endpoint and a restricted HTTPS ingress template. These are planning defaults. Validate available zones, network connectivity, quotas, version support and IAM permissions in the target account before deployment.

- **aws/eks.yaml** passed validation against the local eksctl 0.234.0 schema. The eksctl dry run required an AWS identity and was not completed. No cluster was provisioned.
- **aws/ecr.json** passed offline AWS CLI request validation for an immutable repository. No repository was created. The AWS plan renders an example ECR reference with account 000000000000. Never apply the preview directly.
- **aws/kustomization.yaml** adds a retained encrypted StorageClass to the base deployment. The preview, separate ingress and monitoring resources passed ten schema checks against Kubernetes 1.33 and the downloaded operator schemas. This does not validate EKS admission, network paths or controller behavior.
- **aws/ingress.yaml** is deliberately separate. A future public hostname requires a domain you control, an ACM certificate and the approved operator network CIDR. Replace all three placeholders. Register the exact origin in RELAY_PUBLIC_ORIGIN, verify the AWS Load Balancer Controller, then use a Route 53 alias to the ALB or a subdomain CNAME at your DNS provider. The local hostname cannot be used as public DNS.

## Where the free setup stops

Do not create a managed cluster on the current budget. [EKS charges per cluster-hour](https://aws.amazon.com/eks/pricing/) and nodes, NAT gateways, load balancers and disks can incur additional costs. [ECR storage and transfer](https://aws.amazon.com/ecr/pricing/) also depend on usage and eligibility. No credits are assumed.

If a funded or already-approved environment becomes available, verify AWS SSO identity, region and billing first. Use a private-network runner with access to the cluster API. Install the EBS CSI driver, AWS Load Balancer Controller and CloudNativePG operator, configure backup and restore, provision the secrets described in OPERATIONS.md, then verify the signed and scanned image on Linux. [Push to ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html) only with explicit approval. Resolve the digest from the destination registry. Set RELAY_CONTEXT, RELAY_NAMESPACE, RELAY_IMAGE and RELAY_PROFILE=eks. The existing deploy check performs server-side validation. Applying resources and publishing DNS are separate changes. The deployment script does not register a domain or change DNS.

Keep production probes disabled until there is an approved HTTPS origin, authorized rate, duration and dedicated token. See OPERATIONS.md for the fixed-payload canary. Never replay customer messages or approvals.

## Local verification

The first PostgreSQL recovery attempt timed out on the first post-promotion request. The transaction layer now handles disconnection of checked-out clients and discards damaged connections. A new drill explicitly terminates a checked-out backend between queries. Both repeat drills passed with synchronous streaming, production authentication and local TLS. Each finished 40 of 40 synthetic checks without an application restart. Promotion took 169 ms and 133 ms. A new check was accepted after 269 ms and 194 ms. These are local measurements, not CloudNativePG recovery guarantees.

In a separate 1,000-workflow run with 32 clients, all workflows finished with zero duplicate completions observed. Takeover took 5.165 seconds. HTTP acceptance p95 was 542 ms. A paused coordinator resumed as a standby. All 33 automated tests passed. The raw results are under deploy/results/v09. Physical multi-host failover, provider writes, live production traffic, AWS authentication and Linux container execution remain unverified.
