import type { Server } from 'node:http';
import { createApp } from './app';
import { type AppConfig, loadConfig } from './config';
import { ConsoleLogger, type Logger } from './utils/logger';

/** How long in-flight requests get to finish after a shutdown signal before the process is forced to exit. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

function loadConfigOrExit(logger: Logger): AppConfig {
  try {
    return loadConfig();
  } catch (error) {
    logger.error('Cannot start: configuration is invalid', error);
    process.exit(1);
  }
}

/** Stop accepting new connections, let in-flight requests finish, then exit. */
function shutDownGracefully(server: Server, logger: Logger, signal: NodeJS.Signals): void {
  logger.info(`${signal} received, shutting down`);

  // unref: this timer alone must not keep the process alive once the server has closed.
  setTimeout(() => {
    logger.error(`Shutdown did not finish within ${SHUTDOWN_TIMEOUT_MS}ms, forcing exit`);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  // close() stops new connections; since Node 19 it also closes idle keep-alive connections.
  server.close((error) => {
    if (error) {
      logger.error('Error while closing the server', error);
      process.exit(1);
    }
    logger.info('Server closed');
    process.exit(0);
  });
}

function main(): void {
  // Created here rather than in createApp: it is needed before the app exists, to report startup problems.
  const logger = new ConsoleLogger();

  // After an unexpected crash the process may be in a broken state: log it and exit so it can be restarted cleanly.
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection, exiting', reason);
    process.exit(1);
  });
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception, exiting', error);
    process.exit(1);
  });

  const config = loadConfigOrExit(logger);
  const server = createApp({ config, logger }).listen(config.port, (error) => {
    // Express 5 passes startup errors (e.g. port already in use) to this callback.
    if (error) {
      logger.error(`Cannot listen on port ${config.port}`, error);
      process.exit(1);
    }
    logger.info(`Order splitter listening on http://localhost:${config.port}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => shutDownGracefully(server, logger, signal));
  }
}

main();
