# Security policy

RelayForge is an evolving local-first workflow automation project. Its local security regression tests are not a production security certification.

## Supported versions

| Version | Security fixes |
| --- | --- |
| Current `main` (v1.3 development) | Best effort |
| Older snapshots and experimental branches | Not separately maintained |

## Reporting a vulnerability

Please report suspected vulnerabilities privately through [GitHub Security Advisories](https://github.com/Eern10/RelayForge/security/advisories/new) if private reporting is available. Do not open a public issue containing exploit details, credentials, private workflow data or information that could put users at risk.

Include the affected commit or version, a short explanation of the impact, a minimal reproduction using synthetic data, and any relevant logs with secrets removed. If the private reporting form is unavailable, use the maintainer contact information on the repository owner's profile to request a secure channel; please do not send sensitive evidence in the initial message.

The maintainer will review reports on a best-effort basis, coordinate fixes and publish an advisory when there is a confirmed issue that warrants disclosure. Response and resolution times are not guaranteed.

## Testing boundaries

Test only environments you own or have explicit permission to assess. Use an isolated instance, synthetic data and bounded request rates. Do not access other users' data, trigger real provider actions, disrupt service, or test live credentials.

See [security hardening](SECURITY-HARDENING.md) and the [reliability release notes](docs/reliability-release-2026-12-24.md) for documented controls and verification limits. Production deployment, multi-host security and independent penetration testing remain unverified.
