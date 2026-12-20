# WinterAid Intelligence

**Live Demo:** https://winteraid-intelligence.amplify.app/

> **Blanket Run** — Helping volunteer groups turn donated blankets and jackets into verified, conflict-free shelter deliveries using **AWS Amplify Auth (Amazon Cognito)**, **AWS Lambda**, **API Gateway**, and **Amazon DynamoDB**.

WinterAid Intelligence coordinates winter relief operations across collection centers and partner shelters while solving the two hardest operational problems:
1. **Preventing double-claims** when multiple volunteers race for the same delivery bundle.
2. **Blocking stale deliveries** when a shelter's request is cancelled or its required quantity drops mid-route.

---

## Key Features

- **Volunteer Authentication (Amazon Cognito + Amplify Auth v6)**
  - Modern split-screen Sign In, Sign Up, and 6-digit Email Verification pages.
  - Persistent sessions, password visibility toggles, live password checks, logout, and automatic `401` session-expiry handling.
  - Backend derives volunteer identity strictly from verified JWT `sub` claims — client-supplied `volunteerId` fields are ignored.
- **Inventory Centers (`GET /inventory`)**
  - Real-time center-wise stock tracking across `available`, `reserved`, and `totalStock` for blankets and jackets.
- **Shelter Requests (`GET /requests`, `POST /requests`)**
  - Create and track live shelter requests (`OPEN` → `ALLOCATED` / `PARTIALLY_ALLOCATED`).
- **Nearby Shelter Discovery (`GET /shelters`, `GET /centers`)**
  - Pure Haversine great-circle distance calculation (`src/utils/geo.js`) from any selected collection center (default `C101`).
  - Radius filters (`5 km`, `10 km`, `25 km`, `All`) paired with live shelter needs and urgency badges.
  - Graceful `"Location unavailable"` handling for shelters missing coordinates.
  - *Demo Note:* Included seed coordinates (`C101`, `SH101`–`SH113`) represent approximate **Pune & PCMC localities (`isDemoData: true`)**, not verified shelter street addresses.
- **FairShare Allocation & Atomic Commit (`POST /allocate`, `POST /commit-allocations`)**
  - Ranks open requests by priority score and commits multi-center assignments in a single atomic DynamoDB transaction with optional `commitId` idempotency.
- **Volunteer Pickup & Delivery Lifecycle (`GET /claims`, `POST /claims/*`)**
  - Full atomic state machine across `WinterAidPickupClaims`, `WinterAidAllocations`, `WinterAidShelterRequests`, and `WinterAidInventory`:
    - `RESERVED` / `RELEASED` → **Claim** (`CLAIMED` / `PICKED_UP`) — guarded by claim uniqueness + active request `ConditionCheck` (`allocatedQuantity <= quantity`).
    - `CLAIMED` → **Release** (`RELEASED` / `RESERVED`) — owner only (verified JWT `sub`); released bundles can be cleanly re-claimed.
    - `CLAIMED` → **Start Transit** (`IN_TRANSIT`) — owner only, records `inTransitAt`.
    - `IN_TRANSIT` → **Mark Delivered** (`DELIVERED`, terminal) — owner only, optional `recipientName` (max 120) & `deliveryNote` (max 500), atomically decrements `reserved` and `totalStock` (leaving `available` untouched).
- **Allocation History (`GET /allocations`)**
  - Chronological audit trail of committed allocations and lifecycle statuses.

---

## Architecture

```mermaid
flowchart LR
    U["Volunteer Browser (React 19 + Vite 8)"] -->|"Amplify Auth v6"| C["Amazon Cognito User Pool"]
    U -->|"Authorization: Bearer ID Token"| G["API Gateway (HTTP v2 / REST v1)"]
    G -->|"JWT Authorizer"| L1["WinterAidClaimPickups Lambda"]
    G --> L2["WinterAidCommitAllocations Lambda"]
    G --> L3["WinterAidLocations Lambda"]
    G --> L4["Requests / Inventory / Allocate Lambdas"]
    L1 -->|"TransactWrite + ConditionCheck"| D1["WinterAidPickupClaims"]
    L1 --> D2["WinterAidAllocations"]
    L1 --> D3["WinterAidShelterRequests"]
    L1 --> D4["WinterAidInventory"]
    L2 -->|"TransactWrite + Idempotency Marker"| D2
    L2 --> D3
    L2 --> D4
    L3 -->|"Read-only Scan"| D5["WinterAidShelters"]
    L3 -->|"Read-only Scan"| D6["WinterAidCenters"]
```

---

## Tech Stack

- **Frontend:** React 19, Vite 8, CSS custom properties (navy, emerald, white), AWS Amplify Auth v6
- **Backend:** AWS Lambda (Node.js 20+/22+ ESM), AWS SDK v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`), Amazon API Gateway
- **Database:** Amazon DynamoDB (`ap-south-1`, on-demand `PAY_PER_REQUEST`)
- **Testing:** Node built-in test runner (`node:test`) with zero-install offline DynamoDB stubs

---

## Project Structure

```text
Winter-Aid/
├── backend/
│   ├── CONTRACT.md                         # Authoritative API request/response contract
│   ├── lambdas/
│   │   ├── claim-pickups/                  # Claim, release, re-claim, in-transit, deliver
│   │   │   ├── index.mjs
│   │   │   ├── iam-policy.json
│   │   │   ├── package.json
│   │   │   └── DEPLOYMENT.md
│   │   ├── commit-allocations/             # Transactional FairShare commit + idempotency
│   │   │   └── index.mjs
│   │   └── locations/                      # Read-only GET /shelters & GET /centers
│   │       ├── index.mjs
│   │       ├── iam-policy.json
│   │       ├── package.json
│   │       ├── seed-data.json              # Pune/PCMC DEMO DATA (isDemoData: true)
│   │       └── DEPLOYMENT.md
│   ├── scripts/
│   │   ├── package-claim-pickups.mjs       # Reproducible pure-Node Lambda ZIP packager
│   │   └── package-locations.mjs           # Reproducible pure-Node Lambda ZIP packager
│   └── tests/
│       ├── claim-pickups.test.mjs          # 32 offline atomic/auth/lifecycle tests
│       ├── commit-allocations.test.mjs     # 19 offline validation/idempotency tests
│       ├── locations.test.mjs              # 8 offline pagination/CORS/v1/v2 tests
│       ├── geo.test.mjs                    # 4 offline Haversine distance tests
│       └── stubs/                          # Offline AWS SDK v3 stubs
├── docs/
│   └── PHASE-STATUS.md
├── src/
│   ├── components/
│   │   ├── AuthPages.jsx                   # Login, Signup, Email Verification UI
│   │   ├── OverviewPage.jsx
│   │   ├── ShelterRequestsPage.jsx
│   │   ├── NearbySheltersPage.jsx          # Pune/PCMC proximity discovery
│   │   ├── FairShareAllocationPage.jsx
│   │   ├── InventoryCentersPage.jsx
│   │   ├── PickupClaimsPage.jsx            # Volunteer delivery lifecycle
│   │   ├── AllocationHistoryPage.jsx
│   │   └── Sidebar.jsx
│   ├── config/
│   │   ├── apiConfig.js
│   │   └── authConfig.js                   # Cognito SPA configuration (no secret)
│   ├── context/AuthContext.jsx             # Amplify Auth v6 session context
│   ├── hooks/                              # Data & action hooks per view
│   ├── services/
│   │   ├── api.js                          # Fetch wrapper + Bearer token + 401/403/409
│   │   └── transforms.js                   # Pure payload normalizers
│   └── utils/geo.js                        # Pure Haversine distance helper
├── .env.example
└── vite.config.js                          # Dev/preview /api proxy to API Gateway
```

---

## DynamoDB Tables (`ap-south-1`)

| Table | Primary Key | Purpose |
| --- | --- | --- |
| `WinterAidInventory` | `centerId` (PK), `itemType` (SK) | Tracks `totalStock`, `available`, and `reserved` |
| `WinterAidShelterRequests` | `requestId` (PK) | Shelter demand, `status`, and `allocatedQuantity` |
| `WinterAidAllocations` | `allocationId` (PK) | Committed assignments, `COMMIT#<id>` idempotency markers, delivery status |
| `WinterAidPickupClaims` | `allocationId` (PK) | Volunteer `sub` ownership, timestamps, and optional delivery proof |
| `WinterAidShelters` | `shelterId` (PK) | Shelter metadata & Pune/PCMC demo coordinates |
| `WinterAidCenters` | `centerId` (PK) | Collection center metadata & demo coordinates |

---

## API Routes Summary

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/inventory` | — | Center-wise blanket & jacket stock |
| `GET` / `POST` | `/requests` | — | List or create shelter requests |
| `POST` | `/allocate` | — | Generate FairShare allocation plan (no mutation) |
| `POST` | `/commit-allocations` | — | Atomically commit plan with optional `commitId` |
| `GET` | `/allocations` | — | List committed allocation history |
| `GET` | `/shelters` | — | List shelter locations (`isDemoData` tagged) |
| `GET` | `/centers` | — | List collection center locations |
| `GET` | `/claims` | **JWT** | List non-personal claim & lifecycle records |
| `POST` | `/claims` | **JWT** | Claim or re-claim a `RESERVED` bundle |
| `POST` | `/claims/release` | **JWT** | Release a `CLAIMED` bundle (owner only) |
| `POST` | `/claims/in-transit` | **JWT** | Mark `CLAIMED` bundle as `IN_TRANSIT` (owner only) |
| `POST` | `/claims/deliver` | **JWT** | Mark `IN_TRANSIT` bundle `DELIVERED` & deduct stock (owner only) |
| `OPTIONS` | `/claims*`, `/shelters`, `/centers` | Open | Unauthenticated CORS preflight (`204`) |

Full request/response envelopes and error codes live in [`backend/CONTRACT.md`](backend/CONTRACT.md).

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env`:
```env
VITE_API_BASE_URL=/api
VITE_API_TIMEOUT_MS=10000
```
Optional Cognito overrides (defaults match the public SPA client):
```env
VITE_COGNITO_REGION=ap-south-1
VITE_COGNITO_USER_POOL_ID=<your-user-pool-id>
VITE_COGNITO_CLIENT_ID=<your-spa-app-client-id>
```
> During `npm run dev` and `npm run preview`, `vite.config.js` proxies `/api/*` server-side to API Gateway so local browsers avoid CORS issues.

### 3. Start Dev Server
```bash
npm run dev
```
Open `http://localhost:5173`.

---

## Testing & Verification

### Frontend Lint & Build
```bash
npm run lint
npm run build
```

### Backend Offline Test Suites (63 tests, zero AWS calls)
```bash
node --import ./backend/tests/register.mjs --test backend/tests/claim-pickups.test.mjs
node --import ./backend/tests/register.mjs --test backend/tests/commit-allocations.test.mjs
node --import ./backend/tests/register.mjs --test backend/tests/locations.test.mjs
node --test backend/tests/geo.test.mjs
```

| Suite | Tests |
| --- | --- |
| `claim-pickups.test.mjs` | 32 passing |
| `commit-allocations.test.mjs` | 19 passing |
| `locations.test.mjs` | 8 passing |
| `geo.test.mjs` | 4 passing |

---

## Lambda Packaging & Deployment

Build reproducible, Linux-compatible deployment ZIPs (pure Node `node:zlib` with pinned AWS SDK v3 dependencies):

```bash
node backend/scripts/package-claim-pickups.mjs   # -> backend/dist/claim-pickups.zip
node backend/scripts/package-locations.mjs       # -> backend/dist/locations.zip
```

See the step-by-step AWS Console guides:
- [`backend/lambdas/claim-pickups/DEPLOYMENT.md`](backend/lambdas/claim-pickups/DEPLOYMENT.md)
- [`backend/lambdas/locations/DEPLOYMENT.md`](backend/lambdas/locations/DEPLOYMENT.md)

When deploying to production:
- Replace `<ACCOUNT_ID>` placeholders in each `iam-policy.json` before attaching to Lambda execution roles.
- Pin `ALLOWED_ORIGIN` in Lambda and API Gateway CORS to your production frontend origin and allow `Content-Type,Authorization`.
- Keep all `OPTIONS` routes **unauthenticated**.
