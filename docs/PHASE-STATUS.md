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

## Phase 2 — POST /requests anomaly retest — PENDING (AWS-side)

## Phase 3 — Commit idempotency (`{ allocations, commitId }`) — PENDING

## Phase 4 — Partial-allocation remainder handling — PENDING

## Phase 5 — Commit Lambda reliability fixes (reserved default,
priorityScore sanitization, retryable classification) — PENDING

## Phase 6 — Live concurrency verification — PENDING (mutating; needs approval)

## Phase 7 — Volunteer pickup claiming — PENDING (net-new backend and page)

## Phase 8 — API contract documentation and optional test hardening — PENDING
