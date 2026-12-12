import type { RequestHandler } from 'express';
import { UnsupportedMediaTypeError } from '../utils/errors';

/**
 * If the client declares a body type, it must be JSON; otherwise answer 415. Without this,
 * express.json() silently skips the body and validation reports a confusing "received undefined".
 * req.is() is null when there is no body (e.g. a GET), and such requests always pass. A body with no
 * Content-Type (e.g. an empty POST) is left for validation to report.
 */
export const requireJsonBody: RequestHandler = (req, _res, next) => {
  if (req.headers['content-type'] !== undefined && req.is('application/json') === false) {
    throw new UnsupportedMediaTypeError('Content-Type must be application/json');
  }
  next();
};
