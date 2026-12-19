# ANSWERS

## 1. My approach

I started with the maths, not with Express. The main job of this service is simple to say: split an amount by weights, turn dollars into shares, and work out the day the order runs. I wanted that logic in small plain TypeScript classes that know nothing about HTTP. Express, validation and error handling sit around it as a thin layer.

A request goes through these steps:

```
route -> validation -> controller -> service -> repository
```

- **Validation** (Zod) checks the request once, when it comes in. After that, the rest of the code can trust the data.
- **The controller** only reads the request, calls the service and sends the response. No business logic.
- **The service** (`OrderSplitterService`) runs the steps in order but does no maths itself. It asks other classes to do each part.
- **The repository** saves orders. Today it is a `Map` in memory, but it sits behind an interface so a database can replace it later.

I gave each part of the work its own small class:

| What it does | Class |
|---|---|
| Find the price of a stock | `FixedPriceProvider`, wrapped by `PartnerOverridePriceProvider` |
| Split the total into cents per stock | `LargestRemainderAllocator` |
| Turn dollars into shares, rounded down | `FlooringQuantityCalculator` |
| Work out the execution day | `WeekdayMarketCalendar` |
| Give the current time | `SystemClock` |
| Build the final order (id, text values, leftover cash) | `OrderFactory` |

The service depends on interfaces (like `PriceProvider` or `OrderRepository`), not on the real classes, and gets them through its constructor. This helped in two ways:

1. **Testing is easy.** To test "an order on Saturday runs on Monday", I pass in a fake clock set to a Saturday. I don't have to wait for a real Saturday.
2. **Changes stay small.** A real market price feed, a holiday calendar or a PostgreSQL database would each be one new class. The service would not change.

All the real classes are created in one place, `createApp()` in `src/app.ts`. The tests call the same function but pass in a fixed clock, an empty repository and a silent logger.

For money I used `decimal.js` everywhere and return money as text (`"60.00"`), so no value ever goes through a JavaScript floating-point number.

I wrote the tests before the code for each part. There are unit tests for every class, and API tests that send real HTTP requests to the whole app. Test coverage of `src/` is 100%.

If I started again, I would agree the meaning of SELL and the time zone for the execution date with the partner before writing any code. Those two points took the most thinking, and in a real project they are business decisions, not coding decisions.

## 2. Assumptions

### Business rules

- The currency is USD only.
- Weights are percentages and must add up to 100. I allow a small difference of 0.001 (so 33.333 three times is accepted). Anything else is rejected with a 400 error.
- If the partner sends a price for a stock, that price is used instead of the default $100. Each line in the response says which price was used (`priceSource`: `PARTNER` or `DEFAULT`). I only check that the partner price is a sensible positive number. I don't check it against the market.
- Each line's dollar amount is the total split by weight, in whole cents. I use the largest-remainder method so the lines always add up to exactly the total. If two lines have an equal claim to a leftover cent, the one listed first gets it, so the same request always gives the same answer.
- Share quantities are always rounded down to the configured number of decimals. This way an order never spends (or sells) more than its amount.
- `unallocatedAmount` is the cash left over because of that rounding down. It is the sum over all lines of (line amount minus quantity × price), rounded down to the cent. A line that is too small to buy any shares is still returned with quantity `"0"`, and its whole amount is counted as left over. But if every line rounds down to 0 shares (for example $0.05 at $100 a share with 3 decimals, where the smallest buy is 0.001 shares = $0.10), the order would trade nothing. I reject it with a 400 error ("Amount is too small to buy any shares") instead of returning a success that does nothing, and it is not saved. I check this in the service, not in the request schema, because it depends on the prices and the decimals setting, which the schema does not know.
- SELL uses the same maths as BUY. I read it as "sell this many dollars' worth, split by weight". There is no check against what the user owns, because this service does not know the user's holdings.
- Execution time: the market is open Monday to Friday, 09:30 to 16:00 New York time (the NYSE hours). An order received while it is open runs at once. An order received before the open runs at today's open, and one received after the close or at the weekend runs at the next open. So an order on Saturday at 3pm runs on Monday at 09:30 New York time, not on Monday at 3pm. The time zone and hours are settings, so another market only needs different settings.
- I use the time zone name `America/New_York` rather than "EST". "EST" is always UTC-5, but New York is UTC-4 in summer (EDT), so the open would be an hour wrong for half the year. The built-in `Intl` time zone data handles the change, so I didn't need a date library.
- All times are stored and returned in UTC (ISO strings ending in `Z`). Only the decision "is the market open?" uses New York time.
- The partner can send the user's time zone (`timeZone`, an IANA name such as `Asia/Kolkata`). It is saved with the order, and every response adds a `local` block with the same times on the user's clock (for example `2026-12-14T20:00:00.000+05:30`). It only changes how times are shown: the market's hours still decide when an order runs. If no time zone is sent, I use the market's time zone, New York. The time zone name is stored exactly as sent, because Node's time zone data would rename `Asia/Kolkata` to the old name `Asia/Calcutta`.
- The response field is called `executesAt`, not `executionDate`, because it holds an exact time, not just a day.
- Stock market holidays are not handled.

### Requests and responses

- Unknown fields in the request are rejected. A typo like `"prise"` should not be ignored and quietly fall back to the $100 price.
- Numbers must be sent as JSON numbers, not text.
- All problems in a request are reported together, each with the field it belongs to (for example `portfolio.1.symbol`).
- Duplicate symbols in one portfolio are rejected. Symbols are trimmed and changed to upper case first, so `" aapl"` and `"AAPL"` count as the same.
- Limits I added so requests stay reasonable:
  - amount: at most $1,000,000,000,000, with at most 2 decimal places
  - portfolio: at most 100 stocks
  - symbol: 1 to 12 letters or digits, and it may contain `.` or `-` (like `BRK.B`)
  - partner price: at most $10,000,000, with at most 6 decimal places. Without a limit, a price like `1e-300` produced a share quantity hundreds of digits long.
- The request body must be JSON (`Content-Type: application/json`). Any other type gets a 415 error. The body can be at most 16 KB. A 100-stock order is about 6 KB.
- Inside the code, money is a `Decimal` only while it is being calculated. A saved order stores it as text (`"60.00"`, `"0.323"`), so the order history always returns exactly what the split returned.
- A successful split returns `201 Created` and a `Location` header with the link to the new order.
- In the order list, `page` and `limit` must be plain whole numbers. Values like `0x2` or `1e1` are rejected instead of being quietly converted. Other query parameters that the API doesn't know are ignored.
- Every error uses the same JSON format. Broken JSON gives 400, a body that is too large gives 413, and a body that is not JSON gives 415. An unexpected error gives 500 with a general message, and the details are only written to the server log.

### Storage and running

- Orders are kept in memory only and are lost when the server stops. Saved orders are never overwritten. The history is listed newest first.
- Settings come from environment variables or a `.env` file. They are checked once at startup, and a wrong value stops the server with a clear message. An empty value (like `PORT=`) counts as not set, so the default is used.
- The response time of every request is written to the console, including requests where the client disconnected early.
- When the server is asked to stop (Ctrl+C or `SIGTERM`), it stops taking new requests, lets the current ones finish, and then exits. If that takes more than 10 seconds, it exits anyway.
- If an error happens that nothing catches, the server logs it and exits, so a process manager can restart it cleanly.
- Login, rate limiting and protection against duplicate requests are out of scope for this exercise (see section 4).

## 3. Challenges

**Money and decimals.** In JavaScript, `0.1 + 0.2` is `0.30000000000000004`, and `33.333 + 33.333 + 33.333` is `99.99900000000001`. That is not OK for money, so I used `decimal.js` for every calculation. Even `decimal.js` had a trap: by default it rounds division results half-up at 20 digits. So `amount / price` could become `0.99999…` rounded up to `1` before my "round down" step ran. I fixed this with a separate Decimal setup that keeps 40 digits and cuts off extra digits instead of rounding.

**Leftover cents and leftover cash.** There were two kinds of leftovers, and they needed different fixes:

1. *Cents.* $100 split equally three ways is $33.333… per stock. If you round each line on its own, the total can come out as $99.99 or $100.01. I used the largest-remainder method: round every line down to the cent, then give the missing cents one by one to the lines with the biggest remainders. The lines then always add up to exactly the total.
2. *Shares.* Rounding share quantities down leaves some cash unspent. Instead of hiding it, I return it as `unallocatedAmount`.

**What SELL means.** The task doesn't say if SELL means "sell these shares" or "sell this many dollars' worth". The request has a dollar amount and the service doesn't know what the user owns, so I chose "sell this many dollars' worth, split by weight". I wrote this down as an assumption, because in a real system the partner would need to confirm it.

**Weekends and time zones.** "Markets are open Monday to Friday" leaves open questions: which time zone, and what about an order at 11pm on a Friday? My first version only moved weekend orders to Monday, using UTC days. That was not enough: an order on Saturday at 3pm should run when the market opens on Monday, not at an arbitrary time. So I added trading hours in New York time. The hard part was daylight saving: 09:30 in New York is 14:30 UTC in winter and 13:30 UTC in summer, and an order on a Saturday evening in New York is already Sunday in UTC. I put all the time zone maths in one small `TimeZone` class and tested the weekends when the clocks change. Passing the clock into the service made all of this easy to test.

**Smaller problems along the way.**

- In Express 5, `req.query` can't be replaced by normal assignment. My validation middleware had to define the property in a different way to swap in the cleaned-up query.
- I first expected Express to reject `charset=utf-7`. A failing test showed me that Express accepts any charset starting with `utf-`. The test was wrong, not the code.
- My first version of the "body must be JSON" check rejected an empty POST, because an empty body still sends `Content-Length: 0`. The next version would have rejected a GET request that happens to send a `Content-Type` header. Tests caught both cases before I finished.

## 4. Changes for production

**Security**

- Login for partners: an API key per partner at least, or OAuth2 with short-lived JWT tokens. Every order should record which partner sent it.
- Rate limiting per partner, stored in Redis so the limit works across several servers.
- `helmet` for security headers, and CORS closed, since this API is called by servers, not browsers.
- Keep the request size limits (already 16 KB and 100 stocks) and add request timeouts.
- Keep secrets (database passwords, API keys) in a secrets manager like AWS Secrets Manager or Vault, not in `.env` files.
- Check dependencies for known security problems in the build pipeline (`npm audit`, Dependabot or Snyk).

**Correct and reliable orders**

- An `Idempotency-Key` header on `POST /orders/split`. If a partner retries after a timeout, they get the first order back instead of a second order. For money this is very important.
- A real database: a `PostgresOrderRepository` that uses the same `OrderRepository` interface, with migrations, money stored as `NUMERIC` (never floating point), and an index on `(order_type, created_at)` for the history list.
- A holiday calendar: a `HolidayAwareMarketCalendar` that skips exchange holidays and early-close days.
- Real market prices: a new `PriceProvider` that calls a market data service, with timeouts, retries, caching, and a clear error if a price is missing (never a silent fallback to $100).
- An audit log that records who sent each order, when, and the exact request, and can't be changed later.
- Cursor-based paging for the history, so pages stay correct when new orders arrive.

**Running and monitoring**

- Structured JSON logs (for example with pino) with a request id on every line. The `Logger` interface makes this a small change in `app.ts`.
- Metrics (requests per second, response times, error rate) and tracing with OpenTelemetry, with alerts.
- A separate readiness check (`/ready`) that also checks the database connection.
- A Docker image and a CI/CD pipeline that runs lint, build, tests and the coverage check on every change.
- Several copies of the server behind a load balancer. Once orders live in a database, the server holds no state, so this is simple.
- OpenAPI (Swagger) documentation generated from the Zod schemas, so the docs and the validation always match.

## 5. Use of AI tools

Yes, I used an AI coding assistant for this project.

**How I used it**

- Before writing code, I wrote down my rules for the project: the layers, `decimal.js` for all money maths, rounding share quantities down, and tests before code. I also split the work into small phases (types and config, pricing, quantities, calendar, repository, service, validation, API, tests, docs).
- For each phase I asked it to explain the design first, then write the tests and the code. I stopped after each phase, ran `npm test` and `npm run build` myself, read the changes, and asked it to explain again anything I could not explain myself.
- At the end I asked it to review the whole project like a strict reviewer, and I picked which problems to fix.

**Specific examples**

- The review found that a partner price of `1e-300` was accepted and produced a share quantity 313 digits long. I added limits on the price.
- The review found that sending a `text/plain` body gave a confusing error message. I added a check that returns 415.
- The review pointed out that the service unit test used the real classes instead of fakes, which went against my own testing rules. I rewrote it with fakes.
- Turning on stricter, type-aware lint rules found a hidden `any` type coming from `req.body` in the controller.
- Its suggestions were not always right. A test it wrote expected Express to reject `charset=utf-7`, but Express accepts it. Its first two versions of the "body must be JSON" check were also wrong. In each case a test failed, and the fix was checked against the real library code before I accepted it.

**How it helped**

It made me faster at writing tests and boilerplate, and it was useful for explaining ideas like the largest-remainder method and dependency injection while I worked. The design decisions (what SELL means, rounding down, the UTC execution day, the input limits) were mine. I checked every change by running the tests and reading the code. I don't submit anything I can't explain.
