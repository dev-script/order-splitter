import Decimal from 'decimal.js';
import request from 'supertest';
import { createApp } from '../../src/app';
import type { AppConfig } from '../../src/config';
import type { OrderRepository } from '../../src/repositories/order.repository';
import { InMemoryOrderRepository } from '../../src/repositories/in-memory-order.repository';
import type { Logger } from '../../src/utils/logger';

// December 2026: Friday 11, Saturday 12, Sunday 13, Monday 14.
const MONDAY_MORNING = '2026-12-14T09:30:00.000Z';

const fakeLogger = (): jest.Mocked<Logger> => ({ info: jest.fn(), error: jest.fn() });

interface SetupOptions {
  readonly now?: string;
  readonly config?: Partial<AppConfig>;
  readonly repository?: OrderRepository;
}

/**
 * A fresh app for each test: its own empty repository, a silent logger, and a clock that
 * starts at `now` and moves one second forward per order, so "newest first" is predictable.
 */
function setup({ now = MONDAY_MORNING, config = {}, repository = new InMemoryOrderRepository() }: SetupOptions = {}) {
  const logger = fakeLogger();
  let current = new Date(now);
  const clock = {
    now: () => {
      const time = current;
      current = new Date(current.getTime() + 1000);
      return time;
    },
  };
  const app = createApp({
    config: {
      port: 0,
      quantityDecimalPlaces: 3,
      defaultStockPrice: new Decimal(100),
      market: { timeZone: 'America/New_York', opensAt: { hour: 9, minute: 30 }, closesAt: { hour: 16, minute: 0 } },
      ...config,
    },
    logger,
    clock,
    repository,
  });
  return { app, logger };
}

const sixtyForty = (overrides: object = {}) => ({
  orderType: 'BUY',
  amount: 100,
  portfolio: [
    { symbol: 'AAPL', weight: 60 },
    { symbol: 'TSLA', weight: 40 },
  ],
  ...overrides,
});

type App = ReturnType<typeof setup>['app'];

async function splitOrder(app: App, body: object) {
  return request(app).post('/api/v1/orders/split').send(body).expect(201);
}

describe('GET /health', () => {
  it('reports that the service is up', async () => {
    const res = await request(setup().app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/v1/orders/split', () => {
  it('splits $100 60/40 at the default $100 price (the example from the brief)', async () => {
    const res = await request(setup().app).post('/api/v1/orders/split').send(sixtyForty());

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/v1/orders/${res.body.id}`);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      orderType: 'BUY',
      totalAmount: '100.00',
      currency: 'USD',
      // 09:30Z is 04:30 in New York, before the market opens at 09:30 New York time (14:30Z).
      executesAt: '2026-12-14T14:30:00.000Z',
      createdAt: MONDAY_MORNING,
      // No time zone sent, so the market's time zone is used to show local times.
      timeZone: 'America/New_York',
      lines: [
        { symbol: 'AAPL', weight: '60', priceUsed: '100', priceSource: 'DEFAULT', amount: '60.00', quantity: '0.6' },
        { symbol: 'TSLA', weight: '40', priceUsed: '100', priceSource: 'DEFAULT', amount: '40.00', quantity: '0.4' },
      ],
      unallocatedAmount: '0.00',
      local: { executesAt: '2026-12-14T09:30:00.000-05:00', createdAt: '2026-12-14T04:30:00.000-05:00' },
    });
  });

  it('uses the partner price when one is sent, and floors the quantity', async () => {
    const body = sixtyForty({
      portfolio: [
        { symbol: 'AAPL', weight: 60, price: 185.5 },
        { symbol: 'TSLA', weight: 40 },
      ],
    });

    const res = await splitOrder(setup().app, body);

    expect(res.body.lines[0]).toEqual({
      symbol: 'AAPL',
      weight: '60',
      priceUsed: '185.5',
      priceSource: 'PARTNER',
      amount: '60.00',
      quantity: '0.323', // 60 / 185.5 = 0.32345... floored, not rounded
    });
    expect(res.body.lines[1].priceSource).toBe('DEFAULT');
    // 60 - 0.323 x 185.5 = 0.0835, reported rounded down
    expect(res.body.unallocatedAmount).toBe('0.08');
  });

  it('splits a SELL order with the same maths', async () => {
    const res = await splitOrder(setup().app, sixtyForty({ orderType: 'SELL' }));

    expect(res.body.orderType).toBe('SELL');
    expect(res.body.lines.map((line: { quantity: string }) => line.quantity)).toEqual(['0.6', '0.4']);
  });

  it('makes a 33.33 / 33.33 / 33.34 split add up exactly to the total', async () => {
    const body = sixtyForty({
      portfolio: [
        { symbol: 'AAPL', weight: 33.33 },
        { symbol: 'MSFT', weight: 33.33 },
        { symbol: 'GOOG', weight: 33.34 },
      ],
    });

    const res = await splitOrder(setup().app, body);

    expect(res.body.lines.map((line: { amount: string }) => line.amount)).toEqual(['33.33', '33.33', '33.34']);
    expect(res.body.lines.map((line: { quantity: string }) => line.quantity)).toEqual(['0.333', '0.333', '0.333']);
    expect(res.body.unallocatedAmount).toBe('0.10');
  });

  it.each([
    [3, '33.333'],
    [7, '33.3333333'],
  ])('keeps %i quantity decimals when configured that way', async (quantityDecimalPlaces, quantity) => {
    const { app } = setup({ config: { quantityDecimalPlaces } });

    const res = await splitOrder(app, sixtyForty({ portfolio: [{ symbol: 'AAPL', weight: 100, price: 3 }] }));

    expect(res.body.lines[0].quantity).toBe(quantity);
  });

  it('uses the configured default price', async () => {
    const { app } = setup({ config: { defaultStockPrice: new Decimal(50) } });

    const res = await splitOrder(app, sixtyForty());

    expect(res.body.lines[0]).toMatchObject({ priceUsed: '50', quantity: '1.2' });
  });

  it('keeps a line whose amount is too small to buy any shares, and counts it as unallocated', async () => {
    const body = sixtyForty({
      amount: 10,
      portfolio: [
        { symbol: 'AAPL', weight: 99.5 },
        { symbol: 'TSLA', weight: 0.5 },
      ],
    });

    const res = await splitOrder(setup().app, body);

    expect(res.body.lines).toEqual([
      expect.objectContaining({ symbol: 'AAPL', amount: '9.95', quantity: '0.099' }),
      expect.objectContaining({ symbol: 'TSLA', amount: '0.05', quantity: '0' }),
    ]);
    expect(res.body.unallocatedAmount).toBe('0.10');
  });

  it('refuses, with 400 and nothing saved, an amount too small to buy any shares at all', async () => {
    const { app } = setup();

    const res = await request(app)
      .post('/api/v1/orders/split')
      .send(sixtyForty({ amount: 0.05 }));

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Amount is too small to buy any shares',
      details: [{ path: 'amount', message: expect.any(String) }],
    });
    const history = await request(app).get('/api/v1/orders');
    expect(history.body.total).toBe(0);
  });

  describe("the user's time zone", () => {
    it('shows the times in that zone, while the stored times stay in UTC and the market decides when it runs', async () => {
      const res = await splitOrder(setup().app, sixtyForty({ timeZone: 'Asia/Kolkata' }));

      expect(res.body).toMatchObject({
        executesAt: '2026-12-14T14:30:00.000Z',
        createdAt: MONDAY_MORNING,
        timeZone: 'Asia/Kolkata',
        local: { executesAt: '2026-12-14T20:00:00.000+05:30', createdAt: '2026-12-14T15:00:00.000+05:30' },
      });
    });

    it('keeps showing the times in that zone when the order is read back', async () => {
      const { app } = setup();
      const created = await splitOrder(app, sixtyForty({ timeZone: 'Europe/London' }));

      const one = await request(app).get(`/api/v1/orders/${created.body.id}`);
      const list = await request(app).get('/api/v1/orders');

      expect(one.body).toMatchObject({ timeZone: 'Europe/London', local: created.body.local });
      expect(list.body.data[0]).toEqual(one.body);
    });

    it('answers 400 for an unknown time zone', async () => {
      const res = await request(setup().app)
        .post('/api/v1/orders/split')
        .send(sixtyForty({ timeZone: 'India' }));

      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([{ path: 'timeZone', message: expect.any(String) }]);
    });
  });

  it('upper-cases and trims symbols', async () => {
    const res = await splitOrder(setup().app, sixtyForty({ portfolio: [{ symbol: ' brk.b ', weight: 100 }] }));

    expect(res.body.lines[0].symbol).toBe('BRK.B');
  });

  describe('execution date (New York market, 09:30-16:00, 14:30Z-21:00Z in December)', () => {
    it.each([
      ['Friday while the market is open', '2026-12-11T20:00:00.000Z', '2026-12-11T20:00:00.000Z'],
      ['Friday after the close', '2026-12-11T21:30:00.000Z', '2026-12-14T14:30:00.000Z'],
      ['Saturday 3pm UTC', '2026-12-12T15:00:00.000Z', '2026-12-14T14:30:00.000Z'],
      ['Sunday', '2026-12-13T23:59:59.000Z', '2026-12-14T14:30:00.000Z'],
      ['Monday before the open', '2026-12-14T09:30:00.000Z', '2026-12-14T14:30:00.000Z'],
    ])('an order received on %s executes at %s', async (_day, now, executesAt) => {
      const res = await splitOrder(setup({ now }).app, sixtyForty());

      expect(res.body.executesAt).toBe(executesAt);
      expect(res.body.createdAt).toBe(now);
    });
  });

  describe('validation errors (400, nothing is saved)', () => {
    it.each([
      ['orderType is missing', sixtyForty({ orderType: undefined }), 'orderType'],
      ['orderType is not BUY or SELL', sixtyForty({ orderType: 'HOLD' }), 'orderType'],
      ['orderType is lower case', sixtyForty({ orderType: 'buy' }), 'orderType'],
      ['amount is missing', sixtyForty({ amount: undefined }), 'amount'],
      ['amount is zero', sixtyForty({ amount: 0 }), 'amount'],
      ['amount is negative', sixtyForty({ amount: -100 }), 'amount'],
      ['amount is a string', sixtyForty({ amount: '100' }), 'amount'],
      ['amount has more than 2 decimals', sixtyForty({ amount: 10.005 }), 'amount'],
      ['portfolio is empty', sixtyForty({ portfolio: [] }), 'portfolio'],
      ['portfolio is not an array', sixtyForty({ portfolio: { AAPL: 100 } }), 'portfolio'],
      [
        'weights do not add up to 100',
        sixtyForty({
          portfolio: [
            { symbol: 'AAPL', weight: 60 },
            { symbol: 'TSLA', weight: 30 },
          ],
        }),
        'portfolio',
      ],
      [
        'a symbol appears twice',
        sixtyForty({
          portfolio: [
            { symbol: 'AAPL', weight: 50 },
            { symbol: 'aapl', weight: 50 },
          ],
        }),
        'portfolio.1.symbol',
      ],
      ['a symbol is blank', sixtyForty({ portfolio: [{ symbol: ' ', weight: 100 }] }), 'portfolio.0.symbol'],
      ['a weight is zero', sixtyForty({ portfolio: [{ symbol: 'AAPL', weight: 0 }] }), 'portfolio.0.weight'],
      [
        'a price is negative',
        sixtyForty({ portfolio: [{ symbol: 'AAPL', weight: 100, price: -1 }] }),
        'portfolio.0.price',
      ],
      ['an unknown field is sent', sixtyForty({ currency: 'EUR' }), ''],
    ])('when %s', async (_case, body, path) => {
      const { app } = setup();

      const res = await request(app).post('/api/v1/orders/split').send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toBe('Request body is invalid');
      expect(res.body.error.details).toContainEqual({ path, message: expect.any(String) });

      const history = await request(app).get('/api/v1/orders');
      expect(history.body.total).toBe(0);
    });

    it('when the body is not valid JSON', async () => {
      const res = await request(setup().app)
        .post('/api/v1/orders/split')
        .set('Content-Type', 'application/json')
        .send('{"orderType": "BUY",');

      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Request body is not valid JSON',
        details: [],
      });
    });

    it('answers 415 when the body is not JSON', async () => {
      const res = await request(setup().app)
        .post('/api/v1/orders/split')
        .set('Content-Type', 'text/plain')
        .send('BUY 100 AAPL');

      expect(res.status).toBe(415);
      expect(res.body.error).toEqual({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Content-Type must be application/json',
        details: [],
      });
    });

    it('when there is no body at all', async () => {
      const res = await request(setup().app).post('/api/v1/orders/split');

      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([{ path: '', message: expect.any(String) }]);
    });
  });

  it('answers 500 without internal details when something unexpected fails, and logs it', async () => {
    const failure = new Error('disk full at /var/data');
    const repository: OrderRepository = {
      save: () => Promise.reject(failure),
      findById: () => Promise.resolve(undefined),
      findAll: () => Promise.reject(failure),
    };
    const { app, logger } = setup({ repository });

    const res = await request(app).post('/api/v1/orders/split').send(sixtyForty());

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', details: [] },
    });
    expect(logger.error).toHaveBeenCalledWith('Unhandled error on POST /api/v1/orders/split', failure);
  });
});

describe('GET /api/v1/orders/:id', () => {
  it('returns a saved order exactly as the split returned it', async () => {
    const { app } = setup();
    const created = await splitOrder(app, sixtyForty());

    const res = await request(app).get(`/api/v1/orders/${created.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(created.body);
  });

  it('answers 404 for an unknown id', async () => {
    const res = await request(setup().app).get('/api/v1/orders/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: "Order 'does-not-exist' not found", details: [] },
    });
  });
});

describe('GET /api/v1/orders', () => {
  /** Creates orders of the given types one second apart; returns their ids in creation order. */
  async function createOrders(app: App, types: readonly string[]): Promise<string[]> {
    const ids: string[] = [];
    for (const orderType of types) {
      const res = await splitOrder(app, sixtyForty({ orderType }));
      ids.push(res.body.id);
    }
    return ids;
  }

  it('returns an empty first page when there are no orders', async () => {
    const res = await request(setup().app).get('/api/v1/orders');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], page: 1, limit: 20, total: 0 });
  });

  it('lists orders newest first', async () => {
    const { app } = setup();
    const ids = await createOrders(app, ['BUY', 'SELL', 'BUY']);

    const res = await request(app).get('/api/v1/orders');

    expect(res.body.data.map((order: { id: string }) => order.id)).toEqual([...ids].reverse());
    expect(res.body.total).toBe(3);
  });

  it('pages through the history', async () => {
    const { app } = setup();
    const ids = (await createOrders(app, ['BUY', 'BUY', 'BUY', 'BUY', 'BUY'])).reverse();

    const pages = await Promise.all(
      [1, 2, 3, 4].map((page) => request(app).get(`/api/v1/orders?page=${page}&limit=2`)),
    );

    expect(pages.map((res) => res.body.data.map((order: { id: string }) => order.id))).toEqual([
      ids.slice(0, 2),
      ids.slice(2, 4),
      ids.slice(4),
      [],
    ]);
    pages.forEach((res, index) => expect(res.body).toMatchObject({ page: index + 1, limit: 2, total: 5 }));
  });

  it('filters by order type, and counts only the matching orders', async () => {
    const { app } = setup();
    const ids = await createOrders(app, ['BUY', 'SELL', 'BUY', 'SELL']);

    const res = await request(app).get('/api/v1/orders?orderType=SELL');

    expect(res.body.data.map((order: { id: string }) => order.id)).toEqual([ids[3], ids[1]]);
    expect(res.body.total).toBe(2);
  });

  it.each(['page=0', 'page=abc', 'limit=0', 'limit=101', 'orderType=HOLD'])(
    'answers 400 for an invalid query (%s)',
    async (query) => {
      const res = await request(setup().app).get(`/api/v1/orders?${query}`);

      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('Request query is invalid');
    },
  );
});

describe('every request', () => {
  it('logs its method, url, status and response time in milliseconds', async () => {
    const { app, logger } = setup();
    const logged = new Promise<string>((resolve) => logger.info.mockImplementation(resolve));

    await request(app).post('/api/v1/orders/split').send(sixtyForty()).expect(201);

    expect(await logged).toMatch(/^POST \/api\/v1\/orders\/split 201 \d+\.\d{2}ms$/);
  });

  it('answers an unknown route with a JSON 404', async () => {
    const res = await request(setup().app).delete('/api/v1/orders');

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Route 'DELETE /api/v1/orders' not found");
  });
});
