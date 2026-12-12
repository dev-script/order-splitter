import express from 'express';
import request from 'supertest';
import { requireJsonBody } from '../../src/middleware/require-json.middleware';
import { UnsupportedMediaTypeError } from '../../src/utils/errors';

/** Answers 415 itself, so the middleware can be tested without the real error handler. */
function appWithEcho() {
  const app = express();
  app.use(requireJsonBody);
  app.use(express.json());
  app.get('/ping', (_req, res) => {
    res.json({ ok: true });
  });
  app.post('/echo', (req, res) => {
    res.json({ body: req.body ?? null });
  });
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof UnsupportedMediaTypeError ? 415 : 500).json({ message: (error as Error).message });
  });
  return app;
}

describe('requireJsonBody', () => {
  it.each(['application/json', 'application/json; charset=utf-8'])('lets a %s body through', async (type) => {
    const res = await request(appWithEcho()).post('/echo').set('Content-Type', type).send('{"a":1}');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ body: { a: 1 } });
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded'])('rejects a %s body with 415', async (type) => {
    const res = await request(appWithEcho()).post('/echo').set('Content-Type', type).send('a=1');

    expect(res.status).toBe(415);
    expect(res.body.message).toBe('Content-Type must be application/json');
  });

  it('ignores the Content-Type of a request that has no body, such as a GET', async () => {
    const res = await request(appWithEcho()).get('/ping').set('Content-Type', 'text/plain');

    expect(res.status).toBe(200);
  });

  it('lets a request with no body through, so validation can report the missing body', async () => {
    const res = await request(appWithEcho()).post('/echo');

    expect(res.status).toBe(200);
  });
});
