# Payment Provider Protocol — `valtech.payment-provider-protocol`

A fully-featured VTEX IO payment connector built on the Payment Provider Protocol (PPP). It simulates an acquirer with support for the VTEX test suite, card validation, async authorization flows, redirect-based installment selection, a health endpoint, and interactive Swagger documentation.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Setup & Development](#setup--development)
- [Configuration](#configuration)
  - [Merchant Settings](#merchant-settings)
  - [Country → Acquirer Mapping](#country--acquirer-mapping)
- [Supported Payment Methods](#supported-payment-methods)
- [Authorization Flow](#authorization-flow)
  - [Magic Test Cards](#magic-test-cards)
  - [Luhn Validation](#luhn-validation)
  - [Redirect Payment Method](#redirect-payment-method)
  - [Tokenized Cards](#tokenized-cards)
  - [Async / Retry Flow](#async--retry-flow)
- [Cancellation](#cancellation)
- [Refund](#refund)
- [Settlement](#settlement)
- [Custom Endpoints](#custom-endpoints)
  - [GET /v1/payment-provider-protocol/](#get-v1status)
  - [GET /v1/payment-provider-protocol/openapi.json](#get-v1openapijson)
  - [GET /v1/payment-provider-protocol/swagger-ui](#get-v1swagger-ui)
  - [GET /v1/payment-provider-protocol/installments](#get-v1installments)
  - [POST /v1/payment-provider-protocol/installments](#post-v1installments)
- [Project Structure](#project-structure)
- [Known Constraints](#known-constraints)

---

## Overview

`valtech.payment-provider-protocol` is a reference implementation of a VTEX IO payment connector. It is designed to pass the VTEX Payment Provider test suite out of the box and demonstrates the core patterns needed to build a production-grade connector:

- Synchronous approval and denial via magic test cards
- Asynchronous authorization using the VBase + callback retry pattern
- Redirect-based payment flow with a browser installment selector
- Luhn algorithm validation for non-magic card numbers
- Country-aware acquirer name selection
- Configurable refund behavior (automatic vs. manual)
- OpenAPI 3.0 documentation served directly from the app

---

## Architecture

```
manifest.json                  — App identity, builders, policies
paymentProvider/
  configuration.json           — Connector name, payment methods, custom admin fields
node/
  index.ts                     — Service entry point; wires connector + custom routes
  connector.ts                 — PaymentProvider subclass (authorize/cancel/refund/settle)
  flow.ts                      — Authorization decision engine
  utils.ts                     — randomString(), luhn()
  swagger.ts                   — OpenAPI spec builder + Swagger UI route handler
  status.router.ts             — Health check route handler
  installments.router.ts       — Installment selector (GET renders form, POST saves & redirects)
  service.json                 — Custom route declarations required by the VTEX IO runtime
  package.json                 — Dependencies including swagger-jsdoc, swagger-ui-dist
docs/
  README.md                    — This file
```

**Key architectural decisions:**

- **`PaymentProviderService`** from `@vtex/payment-provider` automatically exposes the standard PPP routes (`/payments`, `/settlements`, `/refunds`, `/cancellations`). The `paymentProvider` builder additionally auto-generates `/manifest` and `/payment-methods` from `configuration.json`. No manual route declaration is needed for any of these.

- **Custom routes** (`/v1/payment-provider-protocol/`, `/v1/payment-provider-protocol/openapi.json`, `/v1/payment-provider-protocol/swagger-ui`, `/v1/payment-provider-protocol/installments`) are declared in `node/service.json` with named keys that match the exported handler objects in the source files. The VTEX IO runtime uses those names to dispatch requests to the correct handler.

- **VBase** (VTEX's managed key-value store) is used to persist `AuthorizationResponse` objects between the initial authorization call and the gateway's retry. This is the only durable state the connector maintains.

---

## Setup & Development

**Prerequisites:** VTEX CLI (`vtex`), Node.js, Yarn.

```bash
# Install dependencies
cd node
yarn install

# Link the app to a development workspace
vtex use my-workspace
vtex link
```

**Important:** After installing or updating dependencies in `node/`, the `@opentelemetry/api` package must be pinned to `1.0.4` to avoid TypeScript parse errors in the VTEX builder-hub (which uses TypeScript 3.x internally). This is handled automatically via the `resolutions` field in `node/package.json`:

```json
"resolutions": {
  "@opentelemetry/api": "1.0.4"
}
```

If you add new packages and see parse-level TypeScript errors from inside `node_modules/@opentelemetry`, run:

```bash
cd node
npx yarn install
```

The `yarn.lock` is what enforces the resolution; `npm install` will not apply it.

---

## Configuration

### Merchant Settings

The connector exposes two configuration fields in the VTEX admin affiliation panel, declared in `paymentProvider/configuration.json`:

| Field | Type | Options | Default | Description |
|---|---|---|---|---|
| `countryOfOperation` | select | BRA, CHL, ARG, COL, PER | BRA | Determines which acquirer name is reported in authorization responses |
| `refundType` | select | automatic, manual | automatic | Controls whether refunds are processed automatically or require manual intervention |

### Country → Acquirer Mapping

The `countryOfOperation` setting maps directly to the acquirer name included in authorization responses:

| Country Code | Acquirer |
|---|---|
| BRA | Cielo |
| CHL | Transbank |
| ARG | Prisma |
| COL | Bancocolombia |
| PER | VisaNet |

If the setting is missing or has an unrecognized value, the acquirer defaults to `TestAcquirer`.

---

## Supported Payment Methods

Declared in `paymentProvider/configuration.json` under `paymentMethods`. All card-based methods support split on capture; BankInvoice supports split on authorize; the redirect method has split disabled.

| Payment Method | Split |
|---|---|
| Visa | onCapture |
| Mastercard | onCapture |
| American Express | onCapture |
| Discover | onCapture |
| JCB | onCapture |
| Diners | onCapture |
| Elo | onCapture |
| Hipercard | onCapture |
| Aura | onCapture |
| Benricompras | onCapture |
| Credz | onCapture |
| Cabal | onCapture |
| BankInvoice | onAuthorize |
| myRedirectPaymentMethod | disabled |

---

## Authorization Flow

The authorization logic lives in `node/flow.ts` (`executeAuthorization`). The decision tree is evaluated in this order:

1. Read `countryOfOperation` from merchant settings → resolve acquirer name
2. If `paymentMethod === 'myRedirectPaymentMethod'` → redirect flow (see below)
3. Extract the card number (null for tokenized cards)
4. Evaluate magic test cards by number
5. If card is tokenized (null number) → async redirect flow
6. All other cards → Luhn validation → approve or deny

### Magic Test Cards

These card numbers are part of the VTEX Payment Provider test suite and produce deterministic outcomes regardless of the Luhn check:

| Card Number | Behavior |
|---|---|
| `4444333322221111` | **Synchronous approval** — returns `approved` immediately |
| `4444333322221112` | **Synchronous denial** — returns `denied` immediately |
| `4222222222222224` | **Async approval** — returns `pending`, schedules callback with `approved` |
| `4222222222222225` | **Async denial** — returns `pending`, schedules callback with `denied` |

### Luhn Validation

Any card number that does not match a magic card is validated using the standard Luhn (mod-10) algorithm (`node/utils.ts`):

- Valid Luhn checksum → `approved`
- Invalid Luhn checksum → `denied`

Most real card numbers pass Luhn. Test cards with arbitrary numbers will be denied if they don't pass the check.

### Redirect Payment Method

When the payment method is `myRedirectPaymentMethod`, the connector immediately responds with a redirect to the installment selector page:

```
https://{workspace}--{account}.myvtex.com/v1/payment-provider-protocol/installments?paymentId={id}&returnUrl={encoded}
```

The browser lands on a form where the buyer selects 1x, 2x, 3x, 6x, or 12x installments. On submission the selection is persisted to VBase and the buyer is redirected back to the checkout's `returnUrl`. The authorization has a 6-hour cancellation deadline (`delayToCancel: 21600`).

### Tokenized Cards

When the card number is `null` (a tokenized card — the gateway holds the PAN, not the connector), the connector:

1. Schedules an async callback with an `approved` response (saved to VBase)
2. Returns a redirect to the installment selector page

This combines the redirect UX with the async flow.

### Async / Retry Flow

For async outcomes (`4222222222222224`, `4222222222222225`, tokenized cards), the connector:

1. Calls `saveAndRetry(request, finalResponse)`:
   - Persists `finalResponse` to VBase under the bucket `authorizations` keyed by `paymentId`
   - Calls `this.callback(request, finalResponse)` to signal the gateway to retry
2. Returns `Authorizations.pending(...)` to the current request

On the gateway's retry, `authorize()` checks VBase first. If a persisted response exists it returns it immediately, short-circuiting all decision logic. This guarantees consistent responses across retries.

---

## Cancellation

Implemented in `connector.ts` → `cancel()`.

| Condition | Outcome |
|---|---|
| `cancellation.requestId` is absent or falsy | **Manual** — returns `cancel-manually` code; operator must cancel in the acquirer portal |
| `cancellation.requestId` is present | **Automatic approval** — generates a random `cancellationId` and returns it |

---

## Refund

Implemented in `connector.ts` → `refund()`.

| Condition | Outcome |
|---|---|
| `refundType` merchant setting is `manual` | **Manual** — returns `refund-manually` code; `refundId` is `null` |
| `refund.value > 1000` | **Manual** — same as above, regardless of `refundType` setting |
| All other cases | **Automatic approval** — generates a random `refundId`, returns `APPROVED` |

The value threshold (> 1000) is currency-unit agnostic (no currency conversion is performed).

---

## Settlement

Implemented in `connector.ts` → `settle()`.

| Condition | Outcome |
|---|---|
| `settlement.value > 1,000,000` | **Denied** — returns `DENIED` code; `settleId` is `null` |
| All other cases | **Approved** — generates a random `settleId`, returns `APPROVED` |

---

## Custom Endpoints

All custom endpoints are declared in `node/service.json` and are publicly accessible (no authentication required).

### GET /v1/payment-provider-protocol/

Returns a health-check payload in JSON.

**Response `200 application/json`:**
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "name": "payment-provider-protocol",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "memoryUsage": { "rss": 0, "heapTotal": 0, "heapUsed": 0, "external": 0 },
  "uptime": 12345.67,
  "environment": "production"
}
```

Use this endpoint to verify the service is running and to check its reported version before and after deployments.

---

### GET /v1/payment-provider-protocol/openapi.json

Returns the full OpenAPI 3.0 specification for the connector as a JSON object.

The spec is built at startup by `swagger-jsdoc` and includes:
- Security schemes (`X-Provider-API-AppKey`, `X-Provider-API-AppToken`)
- Schema definitions for `PaymentAuthorizationRequest`, `AuthorizationResponse`, and `StatusResponse`
- Server variable templates for `{workspace}` and `{account}`

---

### GET /v1/payment-provider-protocol/swagger-ui

Serves an interactive Swagger UI page pre-loaded with the connector's OpenAPI spec (`/v1/payment-provider-protocol/openapi.json`). Open this in a browser to browse and test endpoints.

**Response:** `text/html` — the Swagger UI single-page application.

---

### GET /v1/payment-provider-protocol/installments

Renders an HTML form allowing the buyer to select the number of installments.

**Query parameters:**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `paymentId` | string | yes | The payment transaction ID |
| `returnUrl` | string | yes | URL to redirect to after installment selection |

**Response:** `text/html` — a styled form with options: 1x (No interest), 2x, 3x, 6x, 12x.

---

### POST /v1/payment-provider-protocol/installments

Receives the installment selection from the form, persists it to VBase, and redirects the buyer back to checkout.

**Request body (form-encoded):**

| Field | Type | Description |
|---|---|---|
| `paymentId` | string | The payment transaction ID |
| `returnUrl` | string | Destination after saving |
| `installments` | string | Selected number (e.g., `"3"`) |

**Behavior:**
1. Reads the body via `co-body`
2. Saves `{ installments, savedAt: <ISO timestamp> }` to VBase under bucket `paymentId`, key `"installments"`
3. Responds with a `302` redirect to `returnUrl`

---

## Project Structure

```
payment-provider-example/
├── manifest.json
├── paymentProvider/
│   └── configuration.json        # Connector name, payment methods, custom fields
├── node/
│   ├── index.ts                  # PaymentProviderService entry point
│   ├── connector.ts              # authorize / cancel / refund / settle
│   ├── flow.ts                   # Authorization decision engine
│   ├── utils.ts                  # randomString, luhn
│   ├── swagger.ts                # OpenAPI spec + Swagger UI handler
│   ├── status.router.ts          # Health endpoint
│   ├── installments.router.ts    # Installment selector (GET + POST)
│   ├── service.json              # Custom route declarations
│   ├── package.json              # Dependencies & @opentelemetry resolution
│   └── tsconfig.json             # TypeScript 3.9.7 config
└── docs/
    └── README.md
```

---

## Known Constraints

**TypeScript version:** The VTEX builder-hub uses TypeScript 3.x to compile IO apps. `@opentelemetry/api >= 1.5` introduced `export { value, type X }` mixed syntax (a TypeScript 4.5+ feature), which causes a parse error — not a type error — so `skipLibCheck` does not help. The `resolutions` field in `node/package.json` pins `@opentelemetry/api` to `1.0.4` to avoid this.

**No `package.json` at runtime:** VTEX IO's service sandbox does not bundle `package.json` alongside the compiled output. Any `require('./package.json')` call will throw at runtime. The app version is therefore hardcoded as `const APP_VERSION = '1.0.0'` in both `swagger.ts` and `status.router.ts`.

**Route naming:** VTEX IO's `ServiceConfig.routes` uses named string keys (e.g., `openapi`, `status`) that must match the keys declared in `service.json`. The format `'GET /path': handler` is not supported and will cause a runtime routing error.

**`inbound` not implemented:** This connector sets `public inbound: undefined`. Inbound webhook handling is not required for the current use cases.

**VBase bucket layout:**
- `authorizations` / `{paymentId}` → `AuthorizationResponse` (used by async retry flow)
- `{paymentId}` / `"installments"` → `{ installments, savedAt }` (used by redirect installment flow)
