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

## Phase 1 — Enable API Gateway CORS — NOT COMPLETE (AWS-side, pending)

Status at last measurement: every route (`/inventory`, `/requests`,
`/allocate`, `/commit-allocations`, `/allocations`) responds to browser-origin
requests and OPTIONS preflights without `Access-Control-Allow-Origin`,
`Access-Control-Allow-Methods`, or `Access-Control-Allow-Headers`. Browser
clients therefore cannot use any endpoint; all dashboard pages fall back to
sample data or their error states.

Required AWS-side change (console or CLI, then stage deployment):

1. Enable CORS on each resource with:
   - `Access-Control-Allow-Origin`: dev origin `http://localhost:5173`
     (add the deployed dashboard origin; use `*` only if acceptable for
     these credential-less endpoints).
   - `Access-Control-Allow-Methods`: `GET,POST,OPTIONS`.
   - `Access-Control-Allow-Headers`: `Content-Type`.
2. Deploy the API to its stage; undeployed CORS changes have no effect.
3. Add `Access-Control-Allow-Origin` to every Lambda-authored response
   (success and error) because proxy integrations bypass method-response
   header mapping. The commit Lambda currently returns only
   `Content-Type: application/json`.

Verification after deployment:

```powershell
$b='https://9muoedwqe9.execute-api.ap-south-1.amazonaws.com'
foreach ($p in '/inventory','/requests','/allocate','/commit-allocations','/allocations') {
  $o = Invoke-WebRequest -Uri ($b+$p) -Method Options -UseBasicParsing -Headers @{
    Origin='http://localhost:5173'; 'Access-Control-Request-Method'='POST';
    'Access-Control-Request-Headers'='content-type' }
  "{0}: ACAO=[{1}] ACAM=[{2}] ACAH=[{3}]" -f $p,
    $o.Headers['Access-Control-Allow-Origin'],
    $o.Headers['Access-Control-Allow-Methods'],
    $o.Headers['Access-Control-Allow-Headers']
}
(Invoke-WebRequest -Uri ($b+'/requests') -UseBasicParsing -Headers @{
  Origin='http://localhost:5173' }).Headers['Access-Control-Allow-Origin']
```

Phase 1 is only complete when every OPTIONS response carries all three
headers, GET responses carry the allow-origin header, and the dashboard shows
its live-data state in a browser.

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

## Phase 6 — Live concurrency verification — PENDING (mutating; needs approval)

## Phase 7 — Volunteer pickup claiming — PENDING (net-new backend and page)

## Phase 8 — Contract documentation and test hardening — COMPLETE

`backend/CONTRACT.md` records every route's request/response JSON, the
commit envelope including `commitId`, the 400/409/500 taxonomy, and the CORS
requirements. The offline suite now also covers the empty-string body, the
exactly-100-operation boundary (succeeds), missing-`priorityScore`
sanitization, the inventory update expression, the history Put condition, the
marker-free legacy path, and response CORS headers.
