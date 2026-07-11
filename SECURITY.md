# Security Policy

## Reporting a vulnerability

Please report potential security vulnerabilities privately to [hello@viewright.cc](mailto:hello@viewright.cc) with the subject line `ViewRight security report`. Do not open a public issue until we have confirmed a fix or agreed on disclosure timing.

Include the affected ViewRight version, operating system, reproduction steps, and any proof-of-concept files or screenshots that are safe to share.

## Scope

Reports are welcome for the desktop app, its update and licensing integration, the brokered local-file boundary, and ViewRight-owned Cloudflare Workers in this repository. Third-party document content and external websites opened by a user are not themselves ViewRight services, but sandbox or broker escapes involving them are in scope.

## Supported versions

Security fixes are made against the current release line. The app's updater access is license-gated, but every installed copy remains usable; users can also apply a current installer manually.

We will acknowledge a report and coordinate remediation privately. Please do not include secrets, private license keys, or personal documents unless they are essential to reproduce the issue.
