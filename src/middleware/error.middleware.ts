import type { ErrorRequestHandler, RequestHandler } from 'express';
import {
  AppError,
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../utils/errors';
import type { Logger } from '../utils/logger';

/** Errors thrown by express.json() carry a `type` naming what went wrong, and an HTTP `status`. */
interface BodyParserError extends Error {
  readonly type: string;
  readonly status?: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return error instanceof Error && typeof (error as Partial<BodyParserError>).type === 'string';
}

function isClientErrorStatus(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500;
}

/** Translates request-body problems found by Express's JSON parser into our own errors. */
function fromBodyParser(error: BodyParserError): AppError | undefined {
  switch (error.type) {
    case 'entity.parse.failed':
      return new ValidationError('Request body is not valid JSON');
    case 'entity.too.large':
      return new PayloadTooLargeError('Request body is too large');
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return new UnsupportedMediaTypeError('Request body must be JSON in UTF-8 with no unsupported encoding');
    default:
      // Any other client-side problem reading the body (e.g. the upload was cut short) is still the client's, not a 500.
      return isClientErrorStatus(error.status) ? new ValidationError('Request body could not be read') : undefined;
  }
}

function toAppError(error: unknown): AppError | undefined {
  if (error instanceof AppError) {
    return error;
  }
  return isBodyParserError(error) ? fromBodyParser(error) : undefined;
}

/** Registered after all routes: anything reaching it matched no route. */
export const routeNotFound: RequestHandler = (req) => {
  throw new NotFoundError('Route', `${req.method} ${req.path}`);
};

/** Turns any error into the API's JSON error format. Must be registered last. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    // Too late to send an error body; let Express close the connection.
    if (res.headersSent) {
      next(error);
      return;
    }

    const appError = toAppError(error);
    if (appError) {
      res.status(appError.statusCode).json({
        error: { code: appError.code, message: appError.message, details: appError.details },
      });
      return;
    }

    // Unexpected: log everything for us, tell the client nothing internal.
    logger.error(`Unhandled error on ${req.method} ${req.originalUrl}`, error);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', details: [] } });
  };
}
