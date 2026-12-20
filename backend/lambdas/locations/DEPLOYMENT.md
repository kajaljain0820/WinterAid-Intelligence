# WinterAidLocations — Deployment Guide

Manual AWS deployment reference for `backend/lambdas/locations/index.mjs`.
No AWS resources are created or modified by repository scripts.

> **DEMO DATA NOTICE:** `seed-data.json` contains approximate representative
> Pune and PCMC locality coordinates for hackathon demonstration only — not
> verified shelter street addresses.

## 1. DynamoDB Tables

### `WinterAidCenters`
- **Partition key:** `centerId` (`String`)
- **Billing mode:** On-demand (`PAY_PER_REQUEST`)
- **Seed:** `centers` from [seed-data.json](./seed-data.json) (`C101` — Shivajinagar, Pune)

### `WinterAidShelters`
- **Partition key:** `shelterId` (`String`)
- **Billing mode:** On-demand (`PAY_PER_REQUEST`)
- **Seed:** `shelters` from [seed-data.json](./seed-data.json) (`SH101`–`SH113`)

## 2. Lambda Settings

| Setting | Value |
| --- | --- |
| Function name | `WinterAidLocations` |
| Region | `ap-south-1` |
| Runtime | Node.js 20.x or 22.x (ESM) |
| Handler | `index.handler` |
| Architecture | `x86_64` (or `arm64`) |
| Memory | `256 MB` |
| Timeout | `10 seconds` |
| Package | `backend/dist/locations.zip` (`index.mjs` at ZIP root) |

## 3. Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ALLOWED_ORIGIN` | No | `*` | Sets `Access-Control-Allow-Origin` on all responses |

## 4. IAM Policy

Attach [iam-policy.json](./iam-policy.json) after replacing `<ACCOUNT_ID>`:
- `dynamodb:Scan` on `WinterAidShelters` and `WinterAidCenters`
- CloudWatch Logs write permissions for `/aws/lambda/WinterAidLocations`

## 5. API Gateway Routes & CORS

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/shelters` | List shelter metadata & demo coordinates |
| `GET` | `/centers` | List collection center metadata & demo coordinates |
| `OPTIONS` | `/shelters` | Unauthenticated CORS preflight (`204`) |
| `OPTIONS` | `/centers` | Unauthenticated CORS preflight (`204`) |

Ensure CORS allows `GET,OPTIONS` and headers `Content-Type,Authorization`
(because the frontend attaches `Authorization: Bearer <ID token>` on API requests).

## 6. Build the Deployment Package Locally

```bash
node backend/scripts/package-locations.mjs
```

Outputs `backend/dist/locations.zip`.
