import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../src/middleware/validate.middleware';
import { ValidationError } from '../../src/utils/errors';

const schema = z.object({ count: z.coerce.number().int().min(1) });
const res = {} as Response;

describe('validate middleware', () => {
  it('replaces the body with the parsed value and continues', () => {
    const req = { body: { count: '3' } } as Request;
    const next: NextFunction = jest.fn();

    validate(schema, 'body')(req, res, next);

    expect(req.body).toEqual({ count: 3 });
    expect(next).toHaveBeenCalledWith();
  });

  it('replaces the query even though Express 5 makes req.query a read-only getter', () => {
    const req = Object.create({
      get query() {
        return { count: '7' };
      },
    }) as Request;
    const next: NextFunction = jest.fn();

    validate(schema, 'query')(req, res, next);

    expect(req.query).toEqual({ count: 7 });
    expect(next).toHaveBeenCalledWith();
  });

  it('throws a ValidationError listing each problem, without continuing', () => {
    const req = { body: { count: 0 } } as Request;
    const next: NextFunction = jest.fn();

    let thrown: unknown;
    try {
      validate(schema, 'body')(req, res, next);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ValidationError);
    expect((thrown as ValidationError).message).toBe('Request body is invalid');
    expect((thrown as ValidationError).details).toEqual([
      { path: 'count', message: 'Too small: expected number to be >=1' },
    ]);
    expect(next).not.toHaveBeenCalled();
  });

  it('names the query in the message when the query is invalid', () => {
    const req = { query: {} } as unknown as Request;

    expect(() => validate(schema, 'query')(req, res, jest.fn())).toThrow('Request query is invalid');
  });
});
