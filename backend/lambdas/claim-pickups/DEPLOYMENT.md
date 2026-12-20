# WinterAidClaimPickups — Deployment Guide

Manual AWS deployment reference for `backend/lambdas/claim-pickups/index.mjs`.
No AWS resources are created or modified by the repository scripts.

## 1. Lambda Settings

| Setting | Value |
| --- | --- |
| Function name | `WinterAidClaimPickups` |
| Region | `ap-south-1` |
| Runtime | Node.js 20.x or 22.x (ESM via `index.mjs` + `"type": "module"`) |
| Handler | `index.handler` |
| Architecture | `x86_64` (or `arm64` — dependencies are pure JS) |
| Memory | `256 MB` |
| Timeout | `10 seconds` |
| Package | `backend/dist/claim-pickups.zip` (`index.mjs` at ZIP root) |

## 2. Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ALLOWED_ORIGIN` | No | `*` | Sets `Access-Control-Allow-Origin` on all Lambda-authored responses (including `OPTIONS` preflight). Pin to your production frontend origin when deploying. |

## 3. DynamoDB Tables & Keys

### `WinterAidPickupClaims` (new table to create)
- **Partition key:** `allocationId` (`String`)
- **Sort key:** None
- **Billing mode:** On-demand (`PAY_PER_REQUEST`) recommended
- **Attributes written by Lambda:**
  - `allocationId` (String, PK)
  - `volunteerId` (String)
  - `status` (String: `"CLAIMED"` or `"RELEASED"`)
  - `claimedAt` (String, ISO-8601)
  - `releasedAt` (String, ISO-8601; present only while `"RELEASED"`, removed on re-claim because `Put` replaces the item)

### `WinterAidAllocations` (existing table)
- **Partition key:** `allocationId` (`String`)
- **Attributes read by Lambda:** `requestId`, `shelterId`, `itemType`, `quantity`
- **Attributes updated by Lambda:**
  - `status` (`"RESERVED"` → `"PICKED_UP"` on claim; `"PICKED_UP"` → `"RESERVED"` on release)
  - `pickedUpBy` (set on claim; removed on release)
  - `updatedAt` (set on claim)

### `WinterAidShelterRequests` (existing table)
- **Partition key:** `requestId` (`String`)
- **Checked atomically via `ConditionCheck` on claim:**
  - Request must exist
  - `status` must be `"ALLOCATED"` or `"PARTIALLY_ALLOCATED"`
  - `shelterId` and `itemType` must match the allocation
  - `quantity` must be `>=` the allocation's `quantity` (supports multi-center split allocations)
  - `allocatedQuantity` must be `<=` `quantity` (prevents over-claiming if request quantity is reduced)

## 3a. Authentication (Amazon Cognito JWT Authorizer)

- **Region:** `ap-south-1`
- **User Pool ID:** `ap-south-1_ovaQeBzQ6`
- **App Client ID:** `qgoffoivstot8esistkjdvuv`
- **Issuer (HTTP API v2 JWT Authorizer):** `https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_ovaQeBzQ6`
- **Audience:** `qgoffoivstot8esistkjdvuv`
- **Identity source:** `$request.header.Authorization`
- **Lambda identity derivation:**
  - HTTP API v2: `event.requestContext.authorizer.jwt.claims.sub`
  - REST API v1: `event.requestContext.authorizer.claims.sub`
  - Client-supplied `body.volunteerId` is **ignored**. Missing verified `sub` returns HTTP `401` (`"Authentication required"`).
- **`GET /claims` visibility:** Protected by authentication; returns all claim records with non-personal fields only (`allocationId`, `volunteerId` = opaque Cognito `sub`, `status`, `claimedAt`, optional `releasedAt`) so authenticated volunteers can see which bundles are available vs already claimed without exposing email, name, or phone numbers.

## 4. IAM Execution Role Policy

Attach [iam-policy.json](./iam-policy.json) to the Lambda execution role after
replacing `<ACCOUNT_ID>` with your 12-digit AWS account ID:

- `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:Scan` on `WinterAidPickupClaims`
- `dynamodb:GetItem`, `dynamodb:UpdateItem` on `WinterAidAllocations`
- `dynamodb:ConditionCheckItem` on `WinterAidShelterRequests`
- `dynamodb:UpdateItem` on `WinterAidInventory` (delivery completion deducts `reserved` and `totalStock` atomically)
- `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on `/aws/lambda/WinterAidClaimPickups`

> Note: DynamoDB authorizes each individual operation inside `TransactWriteItems`
> separately (`Put` requires `dynamodb:PutItem`, `Update` requires
> `dynamodb:UpdateItem`, `ConditionCheck` requires `dynamodb:ConditionCheckItem`),
> so these item-level permissions cover both `claimPickup` and `releasePickup`
> transactions without granting excess access.

## 5. API Gateway Routes

The handler supports both **REST API (v1)** (`event.httpMethod`, `event.path` / `event.resource`)
and **HTTP API (v2)** (`event.requestContext.http.method`, `event.rawPath`) payload formats.

Configure these routes pointing to `WinterAidClaimPickups` via Lambda proxy integration:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/claims` | List claim records from `WinterAidPickupClaims` |
| `POST` | `/claims` | Claim a `RESERVED` allocation (or re-claim a `RELEASED` one) |
| `POST` | `/claims/release` | Release a `CLAIMED` allocation (claiming volunteer only) |
| `POST` | `/claims/in-transit` | Transition `CLAIMED`/`PICKED_UP` → `IN_TRANSIT` (claiming volunteer only) |
| `POST` | `/claims/deliver` | Transition `IN_TRANSIT` → `DELIVERED` and deduct `reserved` & `totalStock` (claiming volunteer only) |
| `OPTIONS` | `/claims` | CORS preflight (returns `204` with CORS headers) |
| `OPTIONS` | `/claims/release` | CORS preflight (returns `204` with CORS headers) |
| `OPTIONS` | `/claims/in-transit` | CORS preflight (returns `204` with CORS headers) |
| `OPTIONS` | `/claims/deliver` | CORS preflight (returns `204` with CORS headers) |

## 6. CORS Configuration

- `Access-Control-Allow-Origin`: `<your-frontend-origin>` or `*` (configured via `ALLOWED_ORIGIN` env var on Lambda **and** gateway CORS settings)
- `Access-Control-Allow-Methods`: `GET,POST,OPTIONS`
- `Access-Control-Allow-Headers`: `Content-Type,Authorization`
- Note: Proxy integrations pass Lambda headers directly to the caller, so `OPTIONS`
  requests routed to Lambda return `204` with these headers automatically. Keep
  `OPTIONS /claims`, `OPTIONS /claims/release`, `OPTIONS /claims/in-transit`,
  and `OPTIONS /claims/deliver` **unauthenticated** so browser CORS preflights
  succeed.

## 7. Build the Deployment Package Locally

```bash
node backend/scripts/package-claim-pickups.mjs
```

Outputs `backend/dist/claim-pickups.zip` containing only:
- `index.mjs` (root entry point for `index.handler`)
- `package.json`
- `package-lock.json`
- `node_modules/` (pinned `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb`, installed via `npm ci --omit=dev --ignore-scripts`)

## 8. Manual AWS Deployment Steps

1. Create DynamoDB table `WinterAidPickupClaims` in `ap-south-1` with partition key `allocationId` (`String`).
2. Create an IAM role for Lambda with trust policy for `lambda.amazonaws.com` and attach `iam-policy.json` (replace `<ACCOUNT_ID>`).
3. Create Lambda function `WinterAidClaimPickups` in `ap-south-1` using the settings in Section 1 and the role from Step 2.
4. Upload `backend/dist/claim-pickups.zip`.
5. Set environment variable `ALLOWED_ORIGIN` if restricting browser origins.
6. In API Gateway (`9muoedwqe9`), add routes `GET /claims`, `POST /claims`, `POST /claims/release`, `POST /claims/in-transit`, `POST /claims/deliver`, and unauthenticated `OPTIONS` routes for each path integrated with `WinterAidClaimPickups` (Lambda Proxy Integration).
7. Enable CORS on API Gateway for `GET,POST,OPTIONS` and headers `Content-Type,Authorization` (required for authenticated requests carrying `Authorization: Bearer <ID token>`), then deploy the API stage.
8. Verify with the live frontend Volunteer Pickups page (and authenticated requests against `GET /claims`, `POST /claims`, `POST /claims/release`, `POST /claims/in-transit`, and `POST /claims/deliver`).
