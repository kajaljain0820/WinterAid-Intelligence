# WinterAid Intelligence — Remaining-Work Phase Ledger

Source of truth for the post-review reliability phases. Update this file as
each phase lands so commit history and AWS-side state stay reconcilable.

## Phase 0 — Commit verified work — COMPLETE

Everything from the reliability review is committed and pushed on `main`:

- `45b7a04` feat: add allocation history and inventory centers
- `5bc9d0a` chore: add allocation Lambda source baseline
- `9fda630` test: add allocation Lambda reliability checks

The offline Lambda suite (13 tests) is tracked under `backend/tests/` and is
run with:

```
node --import ./backend/tests/register.mjs --test backend/tests/commit-allocations.test.mjs
```

## Phase 1 — Enable API Gateway CORS — PARTIALLY COMPLETE (dev unblocked; production AWS-side)

Local browser use is unblocked without backend CORS: `vite.config.js` now
proxies same-origin `/api/*` requests server-side to the WinterAid gateway for
both `npm run dev` and `npm run preview`, and `.env` sets
`VITE_API_BASE_URL=/api`. Verified through the preview server: `/api/requests`,
`/api/inventory`, and `/api/allocations` returned live `success:true` payloads,
and a proxied `POST /api/allocate` returned `success:true` — no cross-origin
browser request occurs, so the "Failed to fetch" banners disappear locally.

Production remains AWS-side and unchanged: direct gateway calls still need
`Access-Control-Allow-Origin` (plus POST/`content-type` allowances) deployed on
the stage, and every Lambda-authored response needs the allow-origin header
(implemented in the repository's commit and pickup handlers; the other four
handlers still need it before redeploy). Production builds read
`VITE_API_BASE_URL` from `.env.production`, which is git-ignored like `.env`,
so hosting environments must provide that variable (or an equivalent) at build
time; `.env.example` documents both values.

## Phase 2 — POST /requests anomaly retest — COMPLETE

Retest executed against the live backend. A single creation POST
(`SH109`, `BLANKET`, quantity 5, people in need 8, urgency `LOW`) returned
HTTP 201 with the correct envelope
(`{ success: true, message: "Shelter request created successfully", request }
`, the request object carrying a server-generated `requestId`, `status:
"OPEN"`, and `createdAt`). `GET /requests` immediately showed count 8 with
the new row present and `OPEN`; `POST /allocate` (plan generation only, no
state change) then ranked exactly that request — `totalRequests: 1`,
`FULFILLED`, assigned `C102` quantity 5, priorityScore 45. The earlier
inventory-shaped response is therefore no longer reproducible; the route,
status, and contract are recorded in `backend/CONTRACT.md`. The frontend
service layer accepts 2xx responses, so no client change is required.

## Phase 3 — Commit idempotency — COMPLETE (code and tests; Lambda redeploy pending)

Implemented in `backend/lambdas/commit-allocations/index.mjs` and the
frontend: the FairShare hook generates one `commitId` per plan and sends
`{ allocations, commitId }`; the Lambda writes a `COMMIT#<commitId>` marker
inside the same transaction under `attribute_not_exists`, and a replay whose
cancellation is caused solely by the marker is answered with the stored
counts as HTTP 200 (`"Resources already reserved"`, `"replay": true`).
Older clients omitting `commitId` keep the legacy behavior exactly. Covered
by the offline suite (marker structure plus replay test). Taking effect in
AWS requires redeploying the WinterAidCommitAllocations function.

## Phase 4 — Partial-allocation remainder handling — PENDING

## Phase 5 — Commit Lambda reliability fixes — COMPLETE (code and tests; Lambda redeploy pending)

Applied: `if_not_exists(reserved, 0)` in the inventory update expression,
`priorityScore` sanitized to `null` when missing, retryable classification
(`TransactionConflictException`, `ThrottlingException`, throughput and
request-limit errors) returning 409 with a retry-the-same-commit message, and
CORS headers on every Lambda-authored response (`ALLOWED_ORIGIN` env, `*`
default). An automatic in-handler retry was deliberately not added; retry
guidance is surfaced instead. Offline tests assert the expression string, the
sanitized history field, both retryable statuses, and the response header.

## Phase 6 — Live concurrency verification — COMPLETE

Executed against the live backend with small deliberate fixtures; every
invariant held:

1. Single commit: committing the SH109 plan returned 200 with
   `requestsReserved: 1`, `inventoryItemsUpdated: 1`,
   `allocationRecordsCreated: 1`; SH109 became `ALLOCATED` with
   `allocatedQuantity: 5`; C102 blankets moved available 25 → 20 and
   reserved 55 → 60; history grew 8 → 9.
2. Duplicate replay of the identical plan: HTTP 409 with request-condition
   cancellations `[None, ConditionalCheckFailed, None]` and zero additional
   effect on requests, inventory, or history.
3. Concurrent race on one plan (two parallel commits): exactly one 200
   (`requestsReserved: 2`) and one 409 with `[None, ConditionalCheckFailed,
   ConditionalCheckFailed, None, None]`; SH111/SH112 both `ALLOCATED`;
   inventory moved once (available 20 → 15, reserved 60 → 65); history
   grew 9 → 11 (two records only).
4. Forced rollback (crafted plan referencing nonexistent center C999 against
   the OPEN SH113 request): HTTP 409 with `[ConditionalCheckFailed, None,
   None]`; SH113 remained `OPEN`, history stayed at 11, and stock numbers were
   unchanged — the whole transaction rolled back atomically.
5. Arithmetic invariant: every inventory row satisfies
   `totalStock = available + reserved` (100/0+100, 60/10+50, 80/15+65).

Residual note: live 409 bodies still carry the internal `error` field and
replays are conflicts rather than idempotent successes, confirming the
deployed commit Lambda predates commit `d10bbd4`; those behaviors will flip
to the improved contract once the function is redeployed.

## Phase 7 — Volunteer pickup claiming — COMPLETE (code and offline tests; deploy pending)

Added `backend/lambdas/claim-pickups/index.mjs` serving `POST /claims`,
`POST /claims/release`, and `GET /claims`: claims are single DynamoDB
transactions — a conditional Put on `WinterAidPickupClaims`
(`attribute_not_exists(allocationId)`, first claim wins) plus a conditional
Update on the allocation record (`RESERVED` → `PICKED_UP`, sets `pickedUpBy`);
release restores `RESERVED` and removes `pickedUpBy` only for the claiming
volunteer. Error taxonomy mirrors the commit Lambda (400 validation, 409
contention with volunteer-specific messages, retryable throttling, 500
generic) with no internal details exposed and CORS headers on every response.
Eight offline tests cover validation, transaction structure, duplicate claim,
unavailable allocation, release success, wrong-volunteer release, listing,
and internal-error masking. Frontend adds the Volunteer Pickups page (nav
item `pickups`), `usePickupClaims`, `fetchClaims`/`claimPickup`/
`releasePickup` services, and claim normalization — live-data only, no sample
fallback. Taking effect requires creating the claims table and routes in AWS
and enabling CORS for them alongside Phase 1.

## Phase 8 — Contract documentation and test hardening — COMPLETE

`backend/CONTRACT.md` records every route's request/response JSON, the
commit envelope including `commitId`, the 400/409/500 taxonomy, and the CORS
requirements. The offline suite now also covers the empty-string body, the
exactly-100-operation boundary (succeeds), missing-`priorityScore`
sanitization, the inventory update expression, the history Put condition, the
marker-free legacy path, and response CORS headers.
