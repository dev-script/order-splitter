import { randomUUID } from 'node:crypto';
import express, { type Express } from 'express';
import { type AppConfig, loadConfig } from './config';
import { OrderController } from './controllers/order.controller';
import { errorHandler, routeNotFound } from './middleware/error.middleware';
import { requireJsonBody } from './middleware/require-json.middleware';
import { timing } from './middleware/timing.middleware';
import type { OrderRepository } from './repositories/order.repository';
import { InMemoryOrderRepository } from './repositories/in-memory-order.repository';
import { OrderPresenter } from './presenters/order.presenter';
import { createOrderRouter } from './routes/order.routes';
import { LargestRemainderAllocator } from './services/amount-allocator';
import { WeekdayMarketCalendar } from './services/calendar/weekday-market-calendar';
import { type Clock, SystemClock } from './services/clock';
import { type IdGenerator, OrderFactory } from './services/order-factory';
import { OrderSplitterService } from './services/order-splitter.service';
import { FixedPriceProvider } from './services/pricing/fixed-price.provider';
import { PartnerOverridePriceProvider } from './services/pricing/partner-override-price.provider';
import { FlooringQuantityCalculator } from './services/quantity-calculator';
import { ConsoleLogger, type Logger } from './utils/logger';
import { TimeZone } from './utils/time-zone';

/** A portfolio of 100 stocks is about 6 KB of JSON; anything far larger is not a real order. */
const MAX_BODY_SIZE = '16kb';

/** The parts of the app a caller (usually a test) may replace. Anything not given gets its real version. */
export interface AppDependencies {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly repository: OrderRepository;
  readonly generateId: IdGenerator;
}

/**
 * Composition root: the only place concrete classes are created and connected.
 * Returns the app without listening, so tests can send requests straight to it.
 */
export function createApp(overrides: Partial<AppDependencies> = {}): Express {
  const config = overrides.config ?? loadConfig();
  const logger = overrides.logger ?? new ConsoleLogger();

  const service = new OrderSplitterService({
    clock: overrides.clock ?? new SystemClock(),
    calendar: new WeekdayMarketCalendar(new TimeZone(config.market.timeZone), config.market),
    priceProvider: new PartnerOverridePriceProvider(new FixedPriceProvider(config.defaultStockPrice)),
    quantityCalculator: new FlooringQuantityCalculator(config.quantityDecimalPlaces),
    allocator: new LargestRemainderAllocator(),
    orderFactory: new OrderFactory(overrides.generateId ?? randomUUID),
    repository: overrides.repository ?? new InMemoryOrderRepository(),
    defaultTimeZone: config.market.timeZone,
  });

  const app = express();
  app.disable('x-powered-by');

  // Order matters: timing first so it measures everything; error handling last so it sees every error.
  app.use(timing(logger));
  app.use(requireJsonBody);
  app.use(express.json({ limit: MAX_BODY_SIZE }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/v1/orders', createOrderRouter(new OrderController(service, new OrderPresenter())));

  app.use(routeNotFound);
  app.use(errorHandler(logger));

  return app;
}
