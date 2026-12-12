import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { errorHandler, routeNotFound } from '../../src/middleware/error.middleware';
import type { Logger } from '../../src/utils/logger';
import { NotFoundError, ValidationError } from '../../src/utils/errors';

const fakeLogger = (): jest.Mocked<Logger> => ({ info: jest.fn(), error: jest.fn() });

/** A small app whose GET /boom throws the given value, wired like the real one. */
function appThatThrows(thrown: unknown, logger = fakeLogger()) {
  const app = express();
  app.use(express.json({ limit: '1kb' }));
  app.get('/boom', () => {
    throw thrown;
  });
  app.get('/async-boom', async () => {
    throw thrown;
  });
  app.post('/echo', (req, res) => {
    res.json(req.body);
  });
  app.use(routeNotFound);
  app.use(errorHandler(logger));
  return app;
}

describe('error middleware', () => {
  it('answers a ValidationError with 400 and its details', async () => {
    const error = new ValidationError('Request body is invalid', [{ path: 'amount', message: 'Too small' }]);

    const res = await request(appThatThrows(error)).get('/boom');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request body is invalid',
        details: [{ path: 'amount', message: 'Too small' }],
      },
    });
  });

  it('answers a NotFoundError with 404 and an empty details list', async () => {
    const res = await request(appThatThrows(new NotFoundError('Order', 'abc'))).get('/boom');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: "Order 'abc' not found", details: [] } });
  });

  it('handles errors from async handlers too', async () => {
    const res = await request(appThatThrows(new NotFoundError('Order', 'abc'))).get('/async-boom');

    expect(res.status).toBe(404);
  });

  it.each([new Error('database exploded at /secret/path'), 'a thrown string'])(
    'answers an unexpected error (%p) with a generic 500 and logs it',
    async (thrown) => {
      const logger = fakeLogger();

      const res = await request(appThatThrows(thrown, logger)).get('/boom');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', details: [] },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/secret|stack|exploded/);
      expect(logger.error).toHaveBeenCalledWith('Unhandled error on GET /boom', thrown);
    },
  );

  it('answers malformed JSON with 400', async () => {
    const res = await request(appThatThrows(null))
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"amount": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Request body is not valid JSON',
      details: [],
    });
  });

  it('answers a body over the size limit with 413', async () => {
    const res = await request(appThatThrows(null))
      .post('/echo')
      .send({ padding: 'x'.repeat(2000) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('answers an unsupported charset with 415', async () => {
    const res = await request(appThatThrows(null))
      .post('/echo')
      .set('Content-Type', 'application/json; charset=iso-8859-1')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('answers an unsupported content encoding with 415', async () => {
    const res = await request(appThatThrows(null))
      .post('/echo')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'compress')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('answers any other client-side body problem with 400, without logging it as unhandled', async () => {
    const logger = fakeLogger();
    const thrown = Object.assign(new Error('request size did not match content length'), {
      type: 'request.size.invalid',
      status: 400,
    });

    const res = await request(appThatThrows(thrown, logger)).get('/boom');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Request body could not be read',
      details: [],
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('treats a body-parser error it does not recognise, without a client status, as unexpected (500)', async () => {
    const thrown = Object.assign(new Error('stream is not readable'), { type: 'stream.not.readable' });

    const res = await request(appThatThrows(thrown)).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });

  it('answers an unknown route with 404', async () => {
    const res = await request(appThatThrows(null)).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: "Route 'GET /nope' not found", details: [] });
  });

  it('leaves the error to Express when the response has already started', () => {
    const error = new Error('late failure');
    const next = jest.fn();
    const res = { headersSent: true } as Response;

    errorHandler(fakeLogger())(error, {} as Request, res, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});
