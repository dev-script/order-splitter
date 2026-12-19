# Order Splitter

A REST API for a robo-advisor partner. The partner sends a model portfolio (stocks with percentage weights), a total
dollar amount and an order type (`BUY` or `SELL`). The API splits the amount across the stocks and returns, for each
stock, the dollar amount and the number of shares. It also returns the day the order will run (the market is open
Monday to Friday). Every order is saved in a history that you can list or look up by id.

Data is kept in memory only, so it is lost when the server stops.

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

Press `Ctrl+C` to stop. The server finishes any requests that are still running, then exits.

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

All settings are optional. You can set them as environment variables, or copy `.env.example` to `.env`.
`npm run dev` and `npm start` load the `.env` file by themselves. If there is no `.env` file, `npm run dev` prints
`.env not found. Continuing without it.` This is fine.

An empty value (like `PORT=`) means "use the default". A wrong value stops the server at startup with a message
that says what is wrong.

| Variable | Default | Allowed | Meaning |
|---|---|---|---|
| `PORT` | `3000` | 1-65535 | HTTP port |
| `QUANTITY_DECIMAL_PLACES` | `3` | 0-10 | Decimal places kept on share quantities. Extra digits are rounded **down**. |
| `DEFAULT_STOCK_PRICE` | `100` | a positive decimal, e.g. `100` or `99.5` | Price (USD) used for a stock when the partner does not send one |
| `MARKET_TIME_ZONE` | `America/New_York` | an IANA time zone name | Time zone of the market's opening hours. `America/New_York` handles EST and EDT by itself |
| `MARKET_OPENS_AT` | `09:30` | 24-hour `HH:MM` | Opening time, Monday to Friday, on the market's own clock |
| `MARKET_CLOSES_AT` | `16:00` | 24-hour `HH:MM`, later than `MARKET_OPENS_AT` | Closing time on the market's own clock |

Example: `QUANTITY_DECIMAL_PLACES=7 npm start` (PowerShell: `$env:QUANTITY_DECIMAL_PLACES=7; npm start`).

## API

Base path: `/api/v1`. All request and response bodies are JSON.

In responses, money and share quantities are **text** (`"60.00"`, `"0.323"`), so no digits are lost when the
client reads the JSON. In requests, send numbers as normal JSON numbers.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/orders/split` | Split an order across a portfolio and save it |
| `GET` | `/api/v1/orders` | Order history, newest first, in pages |
| `GET` | `/api/v1/orders/{id}` | One order |
| `GET` | `/health` | Check that the server is running |

> The examples below are for bash. In Windows PowerShell, use `curl.exe` (not `curl`) and put the JSON in a file:
> `curl.exe -X POST http://localhost:3000/api/v1/orders/split -H "Content-Type: application/json" -d "@order.json"`.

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
| `timeZone` | string | Optional. The user's IANA time zone, e.g. `Asia/Kolkata`. Only changes how times are shown (the `local` block); it never changes when the order runs. Default: the market's time zone (`America/New_York`) |

Unknown fields are rejected, so a typo is not quietly ignored. The body must be sent with
`Content-Type: application/json`.

```bash
curl -X POST http://localhost:3000/api/v1/orders/split \
  -H "Content-Type: application/json" \
  -d '{"orderType":"BUY","amount":100,"timeZone":"Asia/Kolkata","portfolio":[{"symbol":"AAPL","weight":60,"price":185.5},{"symbol":"TSLA","weight":40}]}'
```

`201 Created`, with a `Location: /api/v1/orders/{id}` header:

```json
{
  "id": "1dcd1294-7274-490f-8960-0cf1b201a2bb",
  "orderType": "BUY",
  "totalAmount": "100.00",
  "currency": "USD",
  "executesAt": "2026-12-14T14:30:00.000Z",
  "createdAt": "2026-12-12T18:59:23.842Z",
  "timeZone": "Asia/Kolkata",
  "lines": [
    { "symbol": "AAPL", "weight": "60", "priceUsed": "185.5", "priceSource": "PARTNER", "amount": "60.00", "quantity": "0.323" },
    { "symbol": "TSLA", "weight": "40", "priceUsed": "100", "priceSource": "DEFAULT", "amount": "40.00", "quantity": "0.4" }
  ],
  "unallocatedAmount": "0.08",
  "local": {
    "executesAt": "2026-12-14T20:00:00.000+05:30",
    "createdAt": "2026-12-13T00:29:23.842+05:30"
  }
}
```

How to read it:

- `amount` on each line is the total split by weight, in whole cents. The lines always add up to exactly
  `totalAmount` (for example $100 at 33.33 / 33.33 / 33.34 gives `33.33`, `33.33`, `33.34`).
- `quantity` is `amount / priceUsed`, rounded **down** to the configured number of decimals, so an order never spends
  or sells more than its amount. AAPL: 60 / 185.5 = 0.32345... becomes `0.323`.
- `unallocatedAmount` is the cash left over because of that rounding down: 60 - 0.323 x 185.5 = 0.0835, shown as
  `0.08`. A line that is too small to buy any shares is still returned, with quantity `"0"`. If **every** line
  rounds down to 0 shares (for example `amount` 0.05 at $100 a share), the order is refused with a 400 error, because
  it would trade nothing.
- `priceSource` says if the partner's price (`PARTNER`) or the default price (`DEFAULT`) was used.
- `executesAt` is the moment the order runs, in UTC. While the market is open (Monday to Friday, 09:30-16:00
  New York time by default) that is the moment it was received. Otherwise it is the next opening time. This example
  was sent on a Saturday, so it runs on Monday at 09:30 New York time, which is 14:30 UTC in winter (13:30 UTC in
  summer). All times are stored and returned in UTC.
- `timeZone` and `local` show the same two moments on the user's own clock, with the offset from UTC
  (`+05:30` for India). `local.executesAt` and `executesAt` are the same moment written two ways. Only the UTC
  times are stored; the local ones are worked out each time an order is returned, so GET shows them too.
- A `SELL` order is split the same way. It means "sell this many dollars' worth, split by weight".

### GET /api/v1/orders

Query parameters (all optional): `page` (default 1), `limit` (default 20, max 100) and `orderType` (`BUY` or
`SELL`). `page` and `limit` must be plain whole numbers (`2`, not `2.0` or `0x2`).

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
      "executesAt": "2026-12-14T14:30:00.000Z",
      "createdAt": "2026-12-12T18:59:23.842Z",
      "timeZone": "Asia/Kolkata",
      "lines": [ "...as above..." ],
      "unallocatedAmount": "0.08",
      "local": { "executesAt": "2026-12-14T20:00:00.000+05:30", "createdAt": "2026-12-13T00:29:23.842+05:30" }
    }
  ],
  "page": 1,
  "limit": 2,
  "total": 1
}
```

`total` is the number of matching orders on all pages together.

### GET /api/v1/orders/{id}

```bash
curl http://localhost:3000/api/v1/orders/1dcd1294-7274-490f-8960-0cf1b201a2bb
```

`200 OK` with the order, exactly as it was returned when it was created.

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
| 400 | `VALIDATION_ERROR` | The body or query is invalid, the body is not valid JSON, it could not be read, or the amount is too small to buy any shares |
| 404 | `NOT_FOUND` | Unknown order id or unknown route |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 16 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` is not `application/json`, the charset is not UTF, or the body uses an unsupported compression |
| 500 | `INTERNAL_ERROR` | Anything unexpected. The client gets a general message; the details only go to the server log |

All problems in a request are reported together. Example:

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

- Each class does one job. Anything that might change later (prices, calendar, storage, time) is an interface that
  the service gets through its constructor.
- `createApp()` in `src/app.ts` is the only place where the real classes are created and connected. Tests use the same
  function with a fixed clock, an empty repository and a silent logger.
- `PartnerOverridePriceProvider` uses the partner's price when there is one, and otherwise asks
  `FixedPriceProvider` for the default. A real market price feed could be added the same way without changing the
  service.
- All money and share maths uses `decimal.js`, never JavaScript floating-point numbers.
- Requests are checked once, when they come in, by Zod schemas. The code after that can trust the data.

## Project structure

```
src/
  app.ts                      createApp(): creates all the classes and connects them
  server.ts                   starts the server and stops it cleanly
  config/                     reads and checks environment variables (the only place that reads process.env)
  controllers/                HTTP handlers (no business logic)
  routes/                     URL -> validation -> controller
  middleware/                 validation, response-time logging, error handling
  schemas/                    Zod request schemas
  services/                   splitting logic: allocator, quantity calculator, order factory, splitter service
    pricing/                  price providers
    calendar/                 market calendar
  repositories/               OrderRepository interface and in-memory implementation
  types/                      domain types
  utils/                      errors, logger, decimal settings
tests/                        same folders as src/; tests/api/ has the full HTTP tests
```

## Testing

```bash
npm test
npm run test:coverage
```

- Unit tests check each class on its own, using fakes for the classes it works with.
- API tests (`tests/api/`) send real HTTP requests to the whole app with supertest. Each test gets an empty repository
  and a clock it controls.
- Test coverage of `src/` is 100% (`server.ts` is left out, because it only starts the server).

## Dependencies

Runtime:

| Package | Why |
|---|---|
| `express` | HTTP server and routing. Version 5 also passes errors from async handlers to the error handler |
| `zod` | Checks requests and settings, and gives TypeScript types from the same rules |
| `decimal.js` | Exact decimal maths for money and share quantities (avoids `0.1 + 0.2 = 0.30000000000000004`) |

Development:

| Package | Why |
|---|---|
| `typescript` | Types, with `strict` mode on |
| `tsx` | Runs TypeScript directly and restarts on changes, for `npm run dev` |
| `jest`, `ts-jest`, `@types/jest` | Runs the tests, written in TypeScript |
| `supertest`, `@types/supertest` | Sends HTTP requests to the app in tests, without opening a port |
| `eslint`, `@eslint/js`, `typescript-eslint` | Finds code problems, for example a promise that is never awaited |
| `@types/express`, `@types/node` | Type definitions |
| `prettier` | Keeps the code formatting the same everywhere (`npm run format`) |
