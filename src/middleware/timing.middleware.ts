import type { RequestHandler } from 'express';
import type { Logger } from '../utils/logger';

const NANOSECONDS_PER_MILLISECOND = 1_000_000;

/** Logs "METHOD url status 12.34ms" when each response ends. Register it first so it times everything. */
export function timing(logger: Logger): RequestHandler {
  return (req, res, next) => {
    // hrtime is monotonic: unlike Date.now() it cannot jump if the system clock is adjusted mid-request.
    const start = process.hrtime.bigint();

    // 'close' fires for completed and abandoned requests alike; 'finish' would miss clients that disconnect.
    res.once('close', () => {
      const elapsedMs = Number(process.hrtime.bigint() - start) / NANOSECONDS_PER_MILLISECOND;
      const aborted = res.writableFinished ? '' : ' (aborted)';
      logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${elapsedMs.toFixed(2)}ms${aborted}`);
    });

    next();
  };
}
