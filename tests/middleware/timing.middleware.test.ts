import { EventEmitter } from 'node:events';
import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { timing } from '../../src/middleware/timing.middleware';
import type { Logger } from '../../src/utils/logger';

const fakeLogger = (): jest.Mocked<Logger> => ({ info: jest.fn(), error: jest.fn() });

function fakeResponse(statusCode: number, finished: boolean): Response {
  return Object.assign(new EventEmitter(), { statusCode, writableFinished: finished }) as unknown as Response;
}

const req = { method: 'POST', originalUrl: '/api/v1/orders/split' } as Request;

describe('timing middleware', () => {
  it('logs method, url, status and milliseconds once the response is done', () => {
    const logger = fakeLogger();
    const res = fakeResponse(201, true);
    const next = jest.fn();

    timing(logger)(req, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(logger.info).not.toHaveBeenCalled();

    res.emit('close');

    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0][0]).toMatch(/^POST \/api\/v1\/orders\/split 201 \d+\.\d{2}ms$/);
  });

  it('still logs, marked aborted, when the client disconnects before the response finishes', () => {
    const logger = fakeLogger();
    const res = fakeResponse(200, false);

    timing(logger)(req, res, jest.fn());
    res.emit('close');

    expect(logger.info.mock.calls[0][0]).toMatch(/^POST \/api\/v1\/orders\/split 200 \d+\.\d{2}ms \(aborted\)$/);
  });

  it('writes a log line for a real request through Express', async () => {
    const logger = fakeLogger();
    const logged = new Promise<string>((resolve) => logger.info.mockImplementation(resolve));
    const app = express();
    app.use(timing(logger));
    app.get('/ping', (_req, res) => {
      res.json({ ok: true });
    });

    await request(app).get('/ping?x=1').expect(200);

    expect(await logged).toMatch(/^GET \/ping\?x=1 200 \d+\.\d{2}ms$/);
  });
});
