# Remaining Findings Remediation Guide

Scope: production blockers identified in the current workspace. Excludes ID-card upload type validation by request. This plan preserves QR uploads, resumable TUS uploads, per-file printing, ID-card printing, customer tracking, automatic purge, shop dashboards, and existing SQLite data.

## Release gate

Do not deploy the current version publicly until the first four sections are complete and tested. Build and TypeScript checks pass, but no automated test suite exists and ESLint is not installed.

## 1. Print completion deletes files before a physical print succeeds

### Current behavior

`src/components/shopkeeper/ShopkeeperDashboard.tsx` opens a print tab, calls `window.print()`, then immediately calls the completion callback after 350 ms. A 15-second fallback does the same. The callback invokes `mark_file_printed`, which permanently deletes the source file from disk.

Browser APIs cannot determine whether a printer accepted a job, had paper, or successfully produced output. `afterprint` only indicates that the browser print UI closed; it also fires after cancellation in common browsers.

### Impact

- A cancelled print dialog can permanently remove the customer file.
- Printer errors or an offline printer can permanently remove the customer file.
- The customer may need to upload again, contradicting the reliable print-queue promise.

### Safe fix

Keep “Open print view” separate from “Confirm printed”.

1. Open the print tab exactly as today. Do not call `mark_file_printed` from `load`, `afterprint`, or a timeout.
2. In the dashboard, show a compact confirmation action after the tab opens: “Printed successfully”. Keep “Not printed yet” as the default state.
3. Only the explicit confirmation calls `PATCH /api/shop/orders/:id` with `mark_file_printed`.
4. Retain the existing immediate deletion inside the server action. This preserves the privacy feature once the shopkeeper confirms success.
5. For an ID-card merged sheet, require one confirmation for the merged sheet, then mark both source records printed in one server transaction. Do not issue two client-side requests.

### Compatibility and performance

This changes no file formats, database schema, upload behavior, or print viewer URLs. It removes unnecessary timers and network requests, so it cannot slow normal printing.

### Verification

- Open print dialog, cancel it: file must remain previewable and printable.
- Open print dialog, confirm printed: file must return `410 Gone` and order history must update.
- Test popup blocking: no file status change.
- Test one standard file, multiple standard files, and one merged ID-card sheet.

## 2. Final per-file print does not complete the order

### Current behavior

`src/app/api/shop/orders/[id]/route.ts` sets a printed file’s status to `printed`. When all non-rejected files are printed, it sets `filesDeleted` but leaves the order status as `printing`.

### Impact

- Completed orders remain in the active queue.
- Customer tracking reports `printing` forever.
- Daily summary does not increment completed orders or decrement pending orders.
- Later expiry cleanup can incorrectly reject an already completed order.

### Safe fix

Create one server-side completion path used by both `mark_done` and the final `mark_file_printed` action.

1. After marking the file printed, calculate whether every non-rejected file is printed.
2. If true, atomically set order status to `done`, `filesDeleted` to `true`, `deleteFilesAt` to `now`, and preserve `openedAt`.
3. In the same successful request, update tracking to `done` and call the daily-summary transition from the previous active state to `done` exactly once.
4. If false, use status `printing` only when the order is still active.

Use a transaction for database writes. Disk deletion may remain before/after that transaction, but every database update should derive from a fresh current order state.

### Compatibility and performance

No migration required. One existing order lookup plus one update is already performed; this only corrects the final status in that path.

### Verification

- Print final file in a one-file order: status becomes `done`.
- Print last file in a multi-file order: status becomes `done` only after last confirmation.
- Reject one file, print all remaining files: status becomes `done`.
- Check queue, public tracking, daily summary, and admin overview.

## 3. Order transitions are not idempotent or state-guarded

### Current behavior

The shop order endpoint accepts `mark_done`, `reject_order`, and file actions without consistently restricting the order’s current status. Retrying a request can update summaries multiple times. A terminal order can be moved to another terminal state.

### Impact

- Completed/rejected counts can drift.
- A retry after a network timeout can duplicate business side effects.
- Dashboard and customer tracking can disagree about final status.

### Safe fix

Define permitted transitions in one small server helper; do not create a large state-machine framework.

| Current state | Allowed next state |
| --- | --- |
| `new` | `accepted`, `printing`, `done`, `rejected`, `cancelled` |
| `accepted` | `printing`, `done`, `rejected` |
| `printing` | `done`, `rejected` |
| `done`, `rejected`, `cancelled` | no state change |

1. Read current status immediately before the transition.
2. For terminal actions, return the current terminal result without executing deletion, summary, or tracking side effects again.
3. Restrict file print/reject actions to active orders and unprocessed files.
4. Update order, files, and summary from one guarded transition. Prefer conditional `updateMany` with the permitted prior statuses and check `count === 1`.

### Compatibility and performance

Only invalid/replayed requests change behavior. Valid dashboard workflows retain the same endpoints and response shapes. Conditional updates reduce duplicate writes.

### Verification

- Send `mark_done` twice: completion count changes once.
- Send `reject_order` after `done`: return conflict or unchanged terminal result.
- Retry `mark_file_printed`: return idempotent success without duplicate deletion or metrics.

## 4. TUS uploads can be reused or duplicated

### Current behavior

The schemas permit a TUS ID more than once in a standard order or `add_files`/`resubmit` request. ID-card front and back IDs can also be identical. The first move consumes the temp file; later processing accesses a missing file and may return `500` after data loss.

### Impact

- A malformed or retried request can corrupt an upload workflow.
- Concurrent submission attempts can race for the same temp file.
- Resubmit currently deletes old rejected files before every new upload has passed validation.

### Safe fix

1. Validate ID uniqueness before any filesystem operation:
   - standard order: every `files[].tusId` must be unique;
   - ID card: `frontTusId !== backTusId`;
   - add/resubmit: every uploaded ID must be unique.
2. Validate every TUS metadata record and magic-byte signature before moving any file or deleting old resubmission files.
3. Atomically claim each temp upload before use. The smallest approach is an atomic same-filesystem rename from `_tus/<id>` to a private staging name. Failure means the upload has already been claimed and must return `409 Conflict`.
4. Only after all uploads are claimed and validated, create order-file records and finalise moves.
5. For resubmission, retain old files until new files validate and the new database records commit. Delete old files last.
6. On any failure, clean staging files and leave original order/files untouched whenever possible.

### Compatibility and performance

Set-based duplicate validation is O(number of files), bounded at 100. Atomic rename is faster than copying large uploads. No TUS protocol or client changes required.

### Verification

- Submit same `tusId` twice: receive `400`, original temp upload remains usable.
- Use one ID for both ID-card sides: receive `400`.
- Send two simultaneous submissions for same upload: one succeeds; one receives `409`; neither produces a corrupt order.
- Resubmit with one invalid new file: rejected order’s old files remain available.

## 5. Dependency vulnerabilities

### Current behavior

`npm audit --omit=dev` reports seven vulnerabilities: one critical (`next`), three high (`sharp`, `zod`, `postcss`), and three moderate (`file-type`, `uuid`, `node-cron`). Public upload processing uses `file-type` and `sharp`, making those updates particularly important.

### Safe fix

1. Create a dependency-update branch and upgrade `next` to the currently audited fixed major release first. Follow its migration guide, especially config deprecations and React compatibility.
2. Upgrade `sharp` to at least `0.35.6`; rebuild Docker so the patched libvips binary is installed.
3. Upgrade `zod`, `file-type`, `uuid`, and `node-cron` to audited fixed releases. Update code only where each new major requires it.
4. Regenerate lockfile with `npm install`, rebuild image from scratch, then run `npm audit --omit=dev` until it reports zero production vulnerabilities.
5. Run build, lint, type checks, and the regression matrix below after each logical upgrade group. Do not use `npm audit fix --force` blindly.

### Compatibility and performance

Upgrades must be staged because Next and Zod have major-version changes. `sharp` should improve native image-security posture without changing supported image formats; verify ID-card image generation and logo resizing in the regression matrix.

## 6. Rate-limit client IP can be forged

### Current behavior

`src/lib/rate-limit.ts` accepts `cf-connecting-ip`, `x-forwarded-for`, and `x-real-ip` from every request. Direct callers can supply arbitrary values and bypass per-IP limits unless the reverse proxy removes these headers.

### Safe fix

1. Decide the production ingress: Cloudflare, Nginx, Oracle load balancer, or direct container.
2. Configure that proxy to remove client-supplied forwarding headers and set one canonical trusted header.
3. In application code, read only the canonical header when an explicit `TRUST_PROXY=true` production setting is enabled; otherwise use a safe shared fallback bucket.
4. Keep current in-memory limiter for single-container pilot use. Move to Redis only before multi-instance deployment; it is not necessary for this deployment today.

### Compatibility and performance

This retains all existing rate-limit thresholds and avoids a database query per request. Proxy configuration removes bypass capability without adding application latency.

### Verification

- Directly submit different forged `x-forwarded-for` headers: limits must not reset.
- Submit through configured proxy: real distinct client IPs receive independent buckets.
- Confirm Cloudflare/Oracle health checks are not unintentionally throttled.

## 7. Hardcoded production admin accounts

### Current behavior

`src/lib/admin-accounts.ts` enables hardcoded username/password hashes unless `DISABLE_HARDCODED_ADMINS=true` is set. Production safety depends on an easy-to-miss environment variable.

### Safe fix

1. In production, require `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_SECRET_PATH`; fail startup if any is missing or weak.
2. Allow hardcoded accounts only when `NODE_ENV !== 'production'`.
3. Remove deployed default-account hashes after confirming the environment-backed admin account works.
4. Keep session cookies, rate limits, and secret-path protection unchanged.

### Compatibility and performance

Admin routes retain their URLs and login flow. Existing production admins need one environment-backed credential configured before deployment.

## 8. Lint and regression coverage are missing

### Current behavior

`npm run build` and `npm run lint` report that ESLint is not installed. No test files or test-runner configuration exist.

### Safe fix

1. Add ESLint compatible with the installed Next version and a minimal config. Make `npm run lint` fail on actual lint errors.
2. Add route-level regression tests for the first four sections. Use temporary SQLite and temporary storage directories so tests never touch production data.
3. Add a small browser test for the shopkeeper print confirmation UI; mock network calls rather than attempting physical printing.
4. Add CI sequence: `npm ci`, Prisma generate/validate, type check, lint, tests, production build, production dependency audit.

### Minimum regression matrix

| Area | Required assertion |
| --- | --- |
| TUS | duplicate IDs rejected; concurrent claim permits one winner |
| Print | no deletion until explicit confirmation |
| Completion | last print transitions to `done` once |
| Metrics | repeated terminal calls do not alter counts |
| Resubmit | invalid replacement preserves existing rejected files |
| Auth | production refuses hardcoded admin fallback |
| Limits | forged forwarding headers cannot bypass rate limits |
| Upload processing | PDF, Office, image, logo, and ID-card flows still work |

## Suggested implementation order

1. Fix explicit print confirmation and final-order completion together.
2. Add guarded/idempotent state transitions.
3. Add TUS uniqueness, atomic claims, and safe resubmission ordering.
4. Add tests covering those workflows.
5. Patch dependencies and verify Docker image behavior.
6. Lock down proxy IP handling and production admin configuration.
7. Install ESLint and enforce CI checks.

Each step is independently deployable after its regression checks pass. Avoid combining dependency majors with print-flow changes in one release; this keeps rollback narrow and protects existing print-shop operations.
