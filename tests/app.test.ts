import Decimal from 'decimal.js';
import request from 'supertest';
import { createApp } from '../src/app';
import type { Logger } from '../src/utils/logger';

const fakeLogger = (): jest.Mocked<Logger> => ({ info: jest.fn(), error: jest.fn() });

describe('createApp wiring', () => {
  it('builds with every real default when nothing is overridden', () => {
    expect(createApp()).toEqual(expect.any(Function));
  });

  it('serves the health check without exposing the framework', async () => {
    const res = await request(createApp({ logger: fakeLogger() })).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('builds the real collaborators from the injected config, clock and id generator', async () => {
    const app = createApp({
      config: {
        port: 0,
        quantityDecimalPlaces: 7,
        defaultStockPrice: new Decimal(30),
        // Mumbai: a Saturday order waits for Monday 09:15 local time, which is 03:45Z.
        market: { timeZone: 'Asia/Kolkata', opensAt: { hour: 9, minute: 15 }, closesAt: { hour: 15, minute: 30 } },
      },
      logger: fakeLogger(),
      clock: { now: () => new Date('2026-12-12T15:00:00Z') }, // a Saturday
      generateId: () => 'fixed-id',
    });

    const res = await request(app)
      .post('/api/v1/orders/split')
      .send({ orderType: 'BUY', amount: 100, portfolio: [{ symbol: 'aapl', weight: 100 }] });

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/api/v1/orders/fixed-id');
    expect(res.body).toMatchObject({
      id: 'fixed-id',
      executesAt: '2026-12-14T03:45:00.000Z',
      lines: [{ symbol: 'AAPL', priceUsed: '30', priceSource: 'DEFAULT', quantity: '3.3333333' }],
    });
  });

  it('logs the response time of every request through the injected logger', async () => {
    const logger = fakeLogger();
    const logged = new Promise<string>((resolve) => logger.info.mockImplementation(resolve));

    await request(createApp({ logger })).get('/nope').expect(404);

    expect(await logged).toMatch(/^GET \/nope 404 \d+\.\d{2}ms$/);
  });

  it('rejects a body over the size limit before validating it', async () => {
    const res = await request(createApp({ logger: fakeLogger() }))
      .post('/api/v1/orders/split')
      .send({ padding: 'x'.repeat(20_000) });

    expect(res.status).toBe(413);
  });
});
