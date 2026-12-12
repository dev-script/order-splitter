# Order Splitter

A REST API for a robo-advisor partner. The partner sends a model portfolio (stocks and percentage weights), a total
dollar amount and an order type (`BUY` or `SELL`). The API splits the amount across the portfolio and returns, per
stock, the dollar amount and the number of shares, plus the date the orders execute (the market is open Monday to
Friday). Every split is kept in an order history that can be listed and looked up.

Data is held in memory only, so it is lost when the server stops.

## Requirements

- Node.js **22.9 or later** (the scripts use Node's built-in `--env-file-if-exists` flag)
- npm

## Getting started

```bash
npm install
npm run dev          # start with auto-reload on http://localhost:3000
```

Or run the compiled build:

```bash
npm run build        # compile TypeScript to dist/
npm start            # run dist/server.js
```

Every request logs its response time to the console:

```
Order splitter listening on http://localhost:3000
POST /api/v1/orders/split 201 1.72ms
GET /api/v1/orders?page=1&limit=2 200 0.64ms
GET /api/v1/orders/does-not-exist 404 1.32ms
```

Press `Ctrl+C` to stop: the server finishes requests already in progress before exiting.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-reload (tsx watch) |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled build |
| `npm test` | Run all unit and API tests |
| `npm run test:coverage` | Run tests with a coverage report (fails under 90%) |
| `npm run lint` | Lint `src/` and `tests/` with ESLint (type-aware rules on `src/`) |
| `npm run format` | Format `src/` and `tests/` with Prettier |
| `npm run format:check` | Fail if any file is not formatted (for CI) |

## Configuration

All settings are optional. Set them as environment variables, or copy `.env.example` to `.env` (it is loaded
automatically by `npm run dev` and `npm start`; without one, `npm run dev` prints `.env not found. Continuing without
it.`, which is harmless). An empty value (`PORT=`) counts as not set. Invalid values stop the server at startup with a
message saying what is wrong.

| Variable | Default | Allowed | Meaning |
|---|---|---|---|
| `PORT` | `3000` | 1-65535 | HTTP port |
| `QUANTITY_DECIMAL_PLACES` | `3` | 0-10 | Decimal places kept on share quantities. Extra digits are rounded **down**. |
| `DEFAULT_STOCK_PRICE` | `100` | a positive decimal, e.g. `100` or `99.5` | Price (USD) used for a stock when the partner does not send one |

Example: `QUANTITY_DECIMAL_PLACES=7 npm start` (PowerShell: `$env:QUANTITY_DECIMAL_PLACES=7; npm start`).

## API

Base path: `/api/v1`. All request and response bodies are JSON.

Money and share quantities in responses are **strings** (`"60.00"`, `"0.323"`), so no precision is lost in JSON
number parsing. Request numbers are sent as normal JSON numbers.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/orders/split` | Split an order across a portfolio and save it |
| `GET` | `/api/v1/orders` | Order history, newest first, paginated |
| `GET` | `/api/v1/orders/{id}` | One order |
| `GET` | `/health` | Liveness check |

> The examples use bash quoting. In Windows PowerShell call `curl.exe` (not the `curl` alias) and put the JSON in a
> file: `curl.exe -X POST http://localhost:3000/api/v1/orders/split -H "Content-Type: application/json" -d "@order.json"`.

### POST /api/v1/orders/split

Request fields:

| Field | Type | Rules |
|---|---|---|
| `orderType` | string | `"BUY"` or `"SELL"` |
| `amount` | number | Total in USD. Greater than 0, at most 1,000,000,000,000, at most 2 decimal places |
| `portfolio` | array | 1 to 100 items |
| `portfolio[].symbol` | string | 1-12 letters or digits, may contain `.` or `-` (e.g. `BRK.B`). Trimmed and upper-cased. Must be unique |
| `portfolio[].weight` | number | Percentage, greater than 0 and at most 100. All weights must add up to 100 (within 0.001) |
| `portfolio[].price` | number | Optional. Greater than 0, at most 10,000,000, at most 6 decimal places. Overrides the default price for this stock |

Unknown fields are rejected, so a typo cannot be silently ignored. The body must be sent as
`Content-Type: application/json`.

```bash
curl -X POST http://localhost:3000/api/v1/orders/split \
  -H "Content-Type: application/json" \
  -d '{"orderType":"BUY","amount":100,"portfolio":[{"symbol":"AAPL","weight":60,"price":185.5},{"symbol":"TSLA","weight":40}]}'
```

`201 Created`, with a `Location: /api/v1/orders/{id}` header:

```json
{
  "id": "1dcd1294-7274-490f-8960-0cf1b201a2bb",
  "orderType": "BUY",
  "totalAmount": "100.00",
  "currency": "USD",
  "executionDate": "2026-12-14T00:00:00.000Z",
  "createdAt": "2026-12-12T18:59:23.842Z",
  "lines": [
    { "symbol": "AAPL", "weight": "60", "priceUsed": "185.5", "priceSource": "PARTNER", "amount": "60.00", "quantity": "0.323" },
    { "symbol": "TSLA", "weight": "40", "priceUsed": "100", "priceSource": "DEFAULT", "amount": "40.00", "quantity": "0.4" }
  ],
  "unallocatedAmount": "0.08"
}
```

How to read it:

- `amount` per line is the total split by weight, in whole cents. The lines always add up exactly to `totalAmount`
  (e.g. $100 at 33.33 / 33.33 / 33.34 gives `33.33`, `33.33`, `33.34`).
- `quantity` is `amount / priceUsed`, rounded **down** to the configured decimals, so an order never spends or sells
  more than its amount. AAPL: 60 / 185.5 = 0.32345... becomes `0.323`.
- `unallocatedAmount` is the cash left over because quantities are rounded down: 60 - 0.323 x 185.5 = 0.0835, shown
  as `0.08`. A line too small to buy any shares is still returned, with quantity `"0"`.
- `priceSource` says whether the partner's price (`PARTNER`) or the default price (`DEFAULT`) was used.
- `executionDate` is the trading day the order executes on: the same day Monday to Friday; an order received on
  Saturday or Sunday executes the following Monday (the example was sent on a Saturday). Days are in UTC.
- A `SELL` order is split the same way: "sell this many dollars' worth, split by weight".

### GET /api/v1/orders

Query parameters, all optional: `page` (default 1), `limit` (default 20, max 100), `orderType` (`BUY` or `SELL`).
`page` and `limit` must be plain whole numbers (`2`, not `2.0` or `0x2`).

```bash
curl "http://localhost:3000/api/v1/orders?page=1&limit=2&orderType=BUY"
```

`200 OK`:

```json
{
  "data": [
    {
      "id": "1dcd1294-7274-490f-8960-0cf1b201a2bb",
      "orderType": "BUY",
      "totalAmount": "100.00",
      "currency": "USD",
      "executionDate": "2026-12-14T00:00:00.000Z",
      "createdAt": "2026-12-12T18:59:23.842Z",
      "lines": [ "...as above..." ],
      "unallocatedAmount": "0.08"
    }
  ],
  "page": 1,
  "limit": 2,
  "total": 1
}
```

`total` is the number of matching orders across all pages.

### GET /api/v1/orders/{id}

```bash
curl http://localhost:3000/api/v1/orders/1dcd1294-7274-490f-8960-0cf1b201a2bb
```

`200 OK` with the order, exactly as the split returned it.

### GET /health

```bash
curl http://localhost:3000/health
```

```json
{ "status": "ok" }
```

### Errors

Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request body is invalid", "details": [ { "path": "amount", "message": "Amount must be greater than 0" } ] } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | The body or query is invalid, the body is not valid JSON, or it could not be read |
| 404 | `NOT_FOUND` | Unknown order id or unknown route |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 16 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` is not `application/json`, the charset is not UTF, or the body uses an unsupported compression |
| 500 | `INTERNAL_ERROR` | Anything unexpected. No internal details are returned; the error is logged on the server |

All validation problems are reported at once. Example:

```bash
curl -X POST http://localhost:3000/api/v1/orders/split \
  -H "Content-Type: application/json" \
  -d '{"orderType":"HOLD","amount":-1,"portfolio":[{"symbol":"AAPL","weight":60},{"symbol":"aapl","weight":30}]}'
```

`400 Bad Request`:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request body is invalid",
    "details": [
      { "path": "orderType", "message": "Invalid option: expected one of \"BUY\"|\"SELL\"" },
      { "path": "amount", "message": "Amount must be greater than 0" },
      { "path": "portfolio", "message": "Weights must add up to 100 (got 90)" },
      { "path": "portfolio.1.symbol", "message": "Duplicate symbol 'AAPL'" }
    ]
  }
}
```

```bash
curl http://localhost:3000/api/v1/orders/does-not-exist
```

`404 Not Found`:

```json
{ "error": { "code": "NOT_FOUND", "message": "Order 'does-not-exist' not found", "details": [] } }
```

## Design

```
Route -> validate (Zod) -> Controller -> OrderSplitterService -> OrderRepository
                                              |
                                              +-> PriceProvider, AmountAllocator, QuantityCalculator,
                                                  MarketCalendar, Clock, OrderFactory
```

- Each class has one job, and every collaborator that could change is an interface passed in through the
  constructor. `src/app.ts` is the only place concrete classes are created (`createApp()`), so tests can swap in a
  fixed clock, a fresh repository or a test logger.
- Pricing is a Strategy (`FixedPriceProvider`) wrapped by a Decorator (`PartnerOverridePriceProvider`), so a real
  market-data provider can be added without changing the service.
- All money and quantity maths uses `decimal.js`, never JavaScript floating-point numbers.
- Request data is validated once, at the edge, by Zod schemas; everything after that trusts its input.

## Project structure

```
src/
  app.ts                      composition root: createApp() wires everything together
  server.ts                   starts the HTTP server, graceful shutdown
  config/                     reads and validates environment variables (the only place that reads process.env)
  controllers/                thin HTTP handlers
  routes/                     URL -> validation -> controller
  middleware/                 validation, response-time logging, error handling
  schemas/                    Zod request schemas
  services/                   splitting logic: allocator, quantity calculator, order factory, splitter service
    pricing/                  price providers
    calendar/                 market calendar
  repositories/               OrderRepository interface and in-memory implementation
  types/                      domain types
  utils/                      errors, logger, decimal settings
tests/                        mirrors src/; tests/api/ holds end-to-end HTTP tests
```

## Testing

```bash
npm test
npm run test:coverage
```

- Unit tests cover each class on its own, with fakes for its collaborators.
- API tests (`tests/api/`) send real HTTP requests through the fully wired app with supertest, with a fresh
  in-memory repository and a controllable clock per test.
- Coverage of `src/` is 100% (`server.ts`, which only starts the process, is excluded).

## Dependencies

Runtime:

| Package | Why |
|---|---|
| `express` | HTTP server and routing; v5 forwards errors from async handlers to the error middleware |
| `zod` | Validates requests and config, and infers TypeScript types from the same schemas |
| `decimal.js` | Exact decimal arithmetic for money and share quantities (avoids `0.1 + 0.2 = 0.30000000000000004`) |

Development:

| Package | Why |
|---|---|
| `typescript` | Static typing, compiled with `strict` on |
| `tsx` | Runs TypeScript directly with auto-reload for `npm run dev` |
| `jest`, `ts-jest`, `@types/jest` | Test runner, running TypeScript tests without a separate build |
| `supertest`, `@types/supertest` | Sends HTTP requests to the Express app in tests without opening a port |
| `eslint`, `@eslint/js`, `typescript-eslint` | Linting, including type-aware checks such as promises that are never awaited |
| `@types/express`, `@types/node` | Type definitions |
| `prettier` | Consistent code formatting (`npm run format`) |
