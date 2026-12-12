import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ValidationError } from '../utils/errors';

type RequestPart = 'body' | 'query';

/**
 * Checks one part of the request against a schema and replaces it with the parsed result,
 * so later handlers receive clean values (e.g. trimmed symbols, numbers instead of strings).
 */
export function validate(schema: ZodType, part: RequestPart): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
      throw new ValidationError(`Request ${part} is invalid`, details);
    }

    // Express 5 exposes req.query through a read-only getter, so define an own property instead of assigning.
    Object.defineProperty(req, part, { value: result.data, writable: true, enumerable: true, configurable: true });
    next();
  };
}
