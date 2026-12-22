**Code review and verification — December 21, 2026**

The application builds and the focused automated checks pass, but several security, delivery, and storage issues remain. It is not yet possible to confirm that every feature works correctly. This review covers the backend and frontend application, Prisma schema, package scripts, environment examples, and deployment configuration. Findings marked as source review have not been reproduced against live services.

**Verification results**

| Check | Result | What it establishes |
| --- | --- | --- |
| Backend build and unit tests | PASS: 35 tests, 7 suites, zero failures | Compilation, existing vault functional checks and Hostinger client checks, plus 25 focused regression checks |
| Frontend production build | PASS: 19 generated pages | Compilation, type validation, prerendering, and build tracing using the installed dependencies |
| Chrome browser tests | PASS: 5 tests | Login error handling, full-message loading and HTML sanitization, archive request contract, and package editor rendering |
| Frontend typecheck | PASS | TypeScript validation of the current workspace |
| Prisma source validation | PASS | Current MySQL schema syntax and Prisma validation |
| Configured database, read-only | PASS: connection and expected columns across 20 source models | SELECT 1 and information_schema only; no missing source columns or generated-client scalar-field drift at the final check |
| Production dependency audit | FAIL: 29 findings: 9 high, 19 moderate, 1 low | npm advisory matches for the dependency tree; exploitability of each advisory in this application requires assessment |
| Frontend lint | UNAVAILABLE: exits 1 at ESLint setup prompt | There is no configured, repeatable lint check; production compilation is not evidence that lint passes |
| Database integration tests | NOT RUN | No separate TEST_DATABASE_URL was supplied; the configured database was not used for write tests |
| Live SMTP, IMAP, OAuth provider exchange, Redis failover, DNS/provider changes | NOT VERIFIED | Browser/API fixtures do not establish live-service interoperability |

Commands used from the repository root:

```text
pnpm.cmd --filter email-hub-backend test
pnpm.cmd --filter email-hub-frontend test:browser
pnpm.cmd --filter email-hub-frontend typecheck
pnpm.cmd --filter email-hub-backend exec prisma validate
node backend/scripts/check-database.cjs
pnpm.cmd audit --prod --audit-level high
pnpm.cmd --filter email-hub-frontend lint
git diff --check
```

**Fixes implemented in this working tree**

1. **Mailbox authentication is now scoped to one mailbox.** Previously, a mailbox password created an owner-level session and inherited the owner's role. New tokens contain mailboxId; authentication checks the mailbox, login suspension, account status, and session ownership. Mailbox sessions can use their own mail functions but cannot manage the owner's accounts or use admin routes. Account lists and /auth/me preserve the restricted identity. Regression tests cover both permitted access and cross-mailbox/admin rejection. Sources: backend/src/modules/rbac/mailbox-scope.ts, guards.ts, backend/src/modules/auth/auth.service.ts, auth.controller.ts, and backend/src/modules/accounts/accounts.service.ts. See the legacy-session rollout requirement below.

2. **DNS endpoints now authorize domain access before invoking Hostinger.** Mutations and DNS provisioning require domain assignment or an administrator. Viewing/verifying instructions also permits the user's pending domain request. Regression tests verify denied requests do not call the provider. Sources: backend/src/modules/hostinger/domain-access.ts and hostinger.controller.ts. This fixes endpoint authorization; ownership-proof and provisioning semantics still need work below.

3. **OAuth callbacks now validate a one-time browser-bound state.** Plain user IDs are no longer accepted as callback state. Random state expires after ten minutes and is tied to provider, browser cookie, user, and an active session. Tests cover valid Google/Microsoft state, replay, missing cookies, provider mismatch, expiration, revocation, and raw user-ID rejection. Sources: backend/src/modules/accounts/oauth-state.ts and accounts.controller.ts. The state store is in memory, so callbacks require the same running instance. Restarts invalidate pending flows. Multi-instance deployment needs shared state storage. The callback must use the same browser origin that issued its cookie; the examples now route callbacks through the frontend API proxy.

4. **Email HTML is sanitized at rendering and editing boundaries.** Inbox, webmail, editor initialization/preview, and paste now use DOMPurify. Link insertion uses DOM properties rather than interpolated HTML. Drop insertion is prevented. Browser checks confirm executable attributes and javascript links are removed from a fixture message. Sources: frontend/src/lib/sanitize-html.ts, frontend/src/components/RichTextEditor.tsx, and the inbox/webmail pages. Styles and form controls are stripped, which changes the appearance of some HTML mail. External images can still load; image privacy controls are a separate feature.

5. **Webmail now fetches the full selected message.** Folder listings contain preview data, so the previous viewer did not retrieve the message body. The selected-message effect now loads details, marks the list item read, refreshes counts, and discards obsolete responses. Browser regression passes. Source: frontend/src/app/(dashboard)/webmail/page.tsx.

6. **Archive/trash requests use the backend's folder field.** Both single-message actions and bulk trash previously sent targetFolder. The archive browser test now verifies the request payload. Folder mutation also validates the server enum before calling the service. Sources: webmail/page.tsx and backend/src/modules/emails/emails.controller.ts.

7. **Package editor compilation was repaired.** Its local checkbox component collided with the imported Check icon. Renaming it to CheckboxField restores the production build and page rendering. Source: frontend/src/app/(admin)/admin/packages/new/page.tsx.

8. **401 handling preserves form errors and portal navigation.** Incorrect login passwords remain visible on the login form, and password-confirmation failures do not automatically redirect. Expired sessions and logout return to the appropriate login portal. The API defaults to the same-origin /api proxy. Sources: frontend/src/lib/api.ts and auth-context.tsx. Two browser tests cover client/webmail login errors.

9. **Repeated completed send jobs are skipped.** A job for an already SENT message or a draft is no longer transmitted. This closes the straightforward sequential-repeat case; it does not provide atomic concurrency or delivery recovery guarantees. Sending validation now requires at least one To recipient. Sources: backend/src/modules/emails/email-sender.service.ts and backend/src/types/index.ts.

10. **Automatic server pruning preserves messages with attachments.** Sync currently saves bodies only. Pruning now inspects MIME content and retains messages with attachments or inline images. It matches the full Message-ID and completes the FETCH iterator before issuing deletions, preventing the tested command-order deadlock. Sources: backend/src/modules/emails/storage.service.ts and backend/src/test/regressions.unit.test.ts. Text-only server messages are still intentionally deleted when auto-pruning is enabled and a matching local record exists; durable backups and retention policy remain necessary.

11. **Default tests are isolated from configured live credentials.** The runner builds first, discovers source test files, and runs their compiled counterparts with fake database/mail settings. Database integration tests require explicit TEST_DATABASE_URL and replace queue delivery/provider provisioning for synthetic fixtures. A nonexistent standalone worker script was removed; the queue is initialized inside the server. Sources: backend/scripts/run-tests.cjs, integration-setup.cjs, and backend/package.json. The default test command now runs unit tests; integration coverage is a separate command.

12. **Production browser checks have an isolated build directory.** The runner builds into .next-test and owns its server process, avoiding interference with an existing development server and the previous Windows cleanup hang. It restores next-env.d.ts after testing. Existing font families are bundled locally with their OFL licenses, removing failed Google Fonts downloads from the build. DOMPurify and Playwright were added to the pnpm dependency graph. Sources: frontend/scripts/browser-tests.cjs, playwright.config.ts, tests/application.spec.ts, next.config.ts, layout.tsx, and src/app/fonts/.

13. **Setup examples were corrected.** README now references the existing root .env.example. The root database example now uses MySQL, and root/deployment OAuth callback examples match /api/accounts/oauth/{google,microsoft}/callback on the frontend origin. Existing live environment files were not edited.

**Outstanding findings, ordered by practical priority**

1. **HIGH — Existing webmail sessions need revocation during rollout.** New mailbox tokens are restricted, but old mailbox JWTs have no mailboxId and remain indistinguishable from owner sessions. The code change cannot retroactively identify them. Invalidate existing sessions as part of deployment, accounting for the resulting sign-out of legitimate users. Live sessions were not modified during this review. Sources: backend/src/modules/auth/auth.service.ts:391 and backend/src/modules/rbac/guards.ts:84.

2. **HIGH — Mail connections disable TLS certificate verification.** IMAP/SMTP connections use rejectUnauthorized: false, allowing connections without validating server identity. Use normal certificate validation and configure trusted certificates for any private mail service. Source-reviewed occurrences: backend/src/modules/accounts/connection-tester.ts:55 and :115, backend/src/modules/emails/sync.service.ts:53, email-sender.service.ts:173 and :263, and backend/src/modules/admin/admin-notification.service.ts:365 and :553.

3. **HIGH — Production dependencies have known advisory matches.** The audit reports 29 findings, including 9 high. High findings include Nodemailer, PostCSS through Next, Zod, and ws through socket.io-client. Examples: GHSA-rcmh-qjqh-p98v, GHSA-6g55-p6wh-862q, GHSA-r28c-9q8g-f849, GHSA-v53p-9fqp-m79j, GHSA-r7g4-qg5f-qqm2, GHSA-mrhx-c7xc-m3w5, and GHSA-37g9-w4hg-h9qr. Maintainer advisories for the first two were checked. Review applicability and upgrade direct/transitive packages with compatibility checks; some fixes require major version changes. Advisory counts are a December 21, 2026 snapshot. Sources: backend/package.json, frontend/package.json, pnpm-lock.yaml, and the audit command above. Dependency upgrades remain outstanding.

4. **HIGH — Two-factor authentication and forced password reset are not enforced.** Login accepts twoFactorCode but creates sessions after checking the password only. twoFactorEnabled and forcePasswordReset are returned as profile fields without corresponding access gates. Users must not be shown these settings as effective protection until the flows are implemented. Sources: backend/src/types/index.ts:75, backend/src/modules/auth/auth.service.ts:93, and backend/src/modules/rbac/guards.ts:95.

5. **HIGH — Domain verification can activate unprovisioned mailboxes.** The verification service marks all pending accounts on a domain ACTIVE after DNS/provider checks without establishing that each mailbox was created and has usable credentials. This affects every matching domain row, including other users' rows. DNS routing readiness, domain ownership, provisioning, and mailbox activation need distinct checks and transitions. Source: backend/src/modules/hostinger/hostinger.service.ts:1027 and :1057.

6. **HIGH — DNS verification accepts insufficient ownership evidence.** Its fallback accepts generic Hostinger MX/NS/TXT records or a client-supplied custom token matched as a substring. These checks establish routing/provider use rather than control by the requesting tenant. Pending-request authorization now limits who can invoke the route, but it does not strengthen this proof. Use an exact server-issued challenge associated with the authorized request and keep verification free of broad mailbox activation side effects. Source: backend/src/modules/hostinger/hostinger.service.ts:963.

7. **HIGH, conditional — The credential vault has a hardcoded fallback key.** The vault reads process.env directly and can initialize with its fallback when ENCRYPTION_KEY is absent at import time. Environment configuration normally requires a key, but the vault itself should fail closed rather than silently selecting the fallback. Check initialization order and existing encrypted-data compatibility before changing configuration behavior. This review did not change the encryption format or key derivation. Sources: backend/src/crypto/vault.ts:11 and backend/src/config/env.ts:11.

8. **HIGH functional gap — Gmail/Outlook OAuth accounts cannot complete mail operations.** The sender explicitly throws for providers other than IMAP_SMTP, while sync expects IMAP username/password fields rather than OAuth tokens. Successful OAuth account connection therefore does not establish sending/receiving support. Implement the provider transports and token refresh or clearly restrict the offered feature. Sources: backend/src/modules/emails/email-sender.service.ts:212 and sync.service.ts:40.

9. **HIGH functional gap — Attachment handling is incomplete.** Sync parses MIME bodies but never persists parsed attachments. The schema exposes attachments, but the mail routes do not implement a complete upload/download flow. The pruning fix preserves server copies with attachments; it does not make attachments available locally. Sources: backend/src/modules/emails/sync.service.ts:268, emails.routes.ts, and backend/prisma/schema.prisma:236.

10. **HIGH reliability — Delivery is not durable or concurrency-safe in all modes.** The embedded fallback queue exists only in memory and has no restart recovery. Concurrent jobs can both read an unsent message before either updates it. A crash after SMTP acceptance but before the SENT update can still lead to duplicate delivery. Durable enqueue/recovery, atomic job claiming, and an explicit ambiguous-delivery policy need implementation. Sources: backend/src/modules/emails/email-queue.service.ts:15 and :102, email-sender.service.ts:128. The new SENT check fixes sequential completed-job repetition only.

11. **MEDIUM — Daily send limits count completed deliveries only.** Multiple queued requests can pass the same completed-message count and exceed the limit. Reserve capacity atomically when enqueueing and decide how failed deliveries release capacity. Source: backend/src/modules/emails/email-sender.service.ts:54.

12. **MEDIUM — Storage accounting does not represent all retained data.** Recalculation excludes soft-deleted messages although Trash retains their content. Shared mailbox rows each have their own stored messages, but recalculating one row overwrites all same-address usage values. A less-synced linked row can therefore undercount the owner. Draft creation also increments usage without checking available capacity, and quota checks/increments are separate operations. Sources: backend/src/modules/emails/storage.service.ts:29 and :41, emails.service.ts:22. Decide whether storage measures physical copies or logical mailbox contents, then account consistently and atomically.

13. **MEDIUM — Rate limiting trusts a client-supplied forwarded address and retains entries.** The limiter reads X-Forwarded-For directly and has no global cleanup of expired map entries. Configure trusted proxies, use the resolved client address, bound/expire storage, and isolate policies if multiple limiters share the map. Source: backend/src/middleware/rate-limit.middleware.ts:8.

14. **MEDIUM — Some administrative routes bypass the seeded permission model.** Many routes use a shared ADMIN/SUPER_ADMIN role gate while only a few call requirePermission. Determine the intended permissions of a regular ADMIN and apply them consistently. requirePermission also awaits database queries without forwarding rejected promises to Express 4 error handling. Sources: backend/src/modules/admin/admin.routes.ts:176 and backend/src/modules/rbac/guards.ts:135.

15. **MEDIUM — DNS addition can report success without saving anything.** Missing API credentials or most upstream failures fall through to success: true and a message claiming registration in the system, without a corresponding persistent write. Return a truthful failure or implement an explicitly recorded pending operation. Source: backend/src/modules/hostinger/hostinger.service.ts:1480.

16. **MEDIUM — Sync lifecycle needs completion.** Explicit sync does not reject PAUSED accounts and later sets status ACTIVE. IMAP logout occurs on the success path rather than in a finally block. The server initializes the sending queue and storage recalculation, but no automatic incoming-mail listener or scheduler; incoming sync is manual. Read/star/folder actions update local records, and a complete bidirectional provider-state synchronization flow is absent. Sources: backend/src/modules/emails/sync.service.ts:24 and :138, backend/src/modules/emails/emails.service.ts:341, and backend/src/server.ts:8.

17. **POLICY REVIEW — Expired packages enable default modules.** getCurrentPackage returns null on expiry, while moduleEnabled(null, ...) returns true. This may restore entitlements after expiration. Confirm the product policy before changing it. Source: backend/src/modules/admin/package-limits.ts:16.

18. **MEDIUM — A transient profile-fetch error logs the user out.** AuthProvider.refreshProfile calls logout on any failure, including a backend outage, and logout attempts to revoke the session. Handle transport/server failures separately from confirmed authentication failures. Source: frontend/src/lib/auth-context.tsx:64.

19. **Verification gaps — Existing integration tests need maintenance.** An account test still expects a global maxAccounts=1 limit while implementation enforces per-domain/package limits. Cleanup also needs review against AuditLog foreign keys. Establish a disposable MySQL test database, update obsolete expectations, and run all integration tests before claiming database write workflows pass. Sources: backend/src/test/accounts.test.ts:132 and backend/src/test/. Frontend lint also requires actual ESLint configuration and dependencies.

**Scope and rollout notes**

The read-only database check validates column existence only; it does not validate SQL types, constraints, indexes, migrations, data integrity, or concurrent transactions. An earlier Prisma generation attempt encountered a Windows DLL lock; the final read-only check found no scalar-field drift between source and the installed client. Existing development processes were left running.

The browser suite uses synthetic API responses and installed headless Chrome. It does not exercise live backend/database writes, real mailbox credentials, provider OAuth consent/token exchange, Hostinger provisioning, actual DNS changes, external email delivery, attachment downloads, or load/failover behavior. No test mail, DNS mutations, database schema changes, live session revocations, commits, pushes, or deployments were performed.

The next verification milestone is an isolated database integration run and controlled mail-provider interoperability checks after addressing the high-priority open findings. Passing the current checks supports the implemented fixes within their tested scope; it is not proof of complete application correctness.
