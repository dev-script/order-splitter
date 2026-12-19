import Decimal from 'decimal.js';
import type { OrderRepository, Page } from '../../src/repositories/order.repository';
import type { AmountAllocator } from '../../src/services/amount-allocator';
import type { MarketCalendar } from '../../src/services/calendar/market-calendar.interface';
import type { Clock } from '../../src/services/clock';
import type { OrderFactory } from '../../src/services/order-factory';
import { OrderSplitterService } from '../../src/services/order-splitter.service';
import type { PriceProvider, PriceQuote } from '../../src/services/pricing/price-provider.interface';
import type { QuantityCalculator } from '../../src/services/quantity-calculator';
import { CURRENCY, type Order, OrderType, PriceSource, type SplitOrderRequest } from '../../src/types/order.types';
import { NotFoundError, ValidationError } from '../../src/utils/errors';

// Every collaborator is a fake: these tests check what the service asks each one, not the maths
// (each collaborator has its own tests, and tests/api checks the real classes working together).

const NOW = new Date('2026-12-12T10:00:00.000Z');
const EXECUTION_DATE = new Date('2026-12-14T14:30:00.000Z');

const AAPL_QUOTE: PriceQuote = { price: new Decimal('185.5'), source: PriceSource.PARTNER };
const TSLA_QUOTE: PriceQuote = { price: new Decimal(100), source: PriceSource.DEFAULT };

const BUILT_ORDER: Order = {
  id: 'order-1',
  orderType: OrderType.BUY,
  totalAmount: '100.00',
  currency: CURRENCY,
  executesAt: EXECUTION_DATE.toISOString(),
  createdAt: NOW.toISOString(),
  timeZone: 'America/New_York',
  lines: [],
  unallocatedAmount: '0.00',
};

const request: SplitOrderRequest = {
  orderType: OrderType.BUY,
  amount: 100,
  portfolio: [
    { symbol: 'AAPL', weight: 60, price: 185.5 },
    { symbol: 'TSLA', weight: 40 },
  ],
};

function buildService() {
  const fakes = {
    clock: { now: jest.fn<Date, []>(() => NOW) } satisfies Clock,
    calendar: { executionTimeFor: jest.fn(() => EXECUTION_DATE) } satisfies MarketCalendar,
    priceProvider: {
      getPrice: jest.fn(async ({ symbol }) => (symbol === 'AAPL' ? AAPL_QUOTE : TSLA_QUOTE)),
    } satisfies PriceProvider,
    allocator: {
      allocate: jest.fn(() => [new Decimal('60.00'), new Decimal('40.00')]),
    } satisfies AmountAllocator,
    quantityCalculator: {
      calculate: jest.fn((amount: Decimal) => (amount.eq(60) ? new Decimal('0.323') : new Decimal('0.4'))),
    } satisfies QuantityCalculator,
    orderFactory: { create: jest.fn(() => BUILT_ORDER) } satisfies Pick<OrderFactory, 'create'>,
    repository: {
      save: jest.fn(async () => undefined),
      findById: jest.fn(async (): Promise<Order | undefined> => undefined),
      findAll: jest.fn(),
    } satisfies OrderRepository,
    defaultTimeZone: 'America/New_York',
  };
  return { service: new OrderSplitterService(fakes), ...fakes };
}

describe('OrderSplitterService', () => {
  describe('split', () => {
    it('asks the allocator to split the total by the portfolio weights', async () => {
      const { service, allocator } = buildService();

      await service.split(request);

      expect(allocator.allocate).toHaveBeenCalledWith(new Decimal(100), [new Decimal(60), new Decimal(40)]);
    });

    it('asks the price provider for a price for every portfolio item', async () => {
      const { service, priceProvider } = buildService();

      await service.split(request);

      expect(priceProvider.getPrice.mock.calls).toEqual([[request.portfolio[0]], [request.portfolio[1]]]);
    });

    it("converts each line's amount to shares at that line's own price", async () => {
      const { service, quantityCalculator } = buildService();

      await service.split(request);

      expect(quantityCalculator.calculate.mock.calls).toEqual([
        [new Decimal('60.00'), AAPL_QUOTE.price],
        [new Decimal('40.00'), TSLA_QUOTE.price],
      ]);
    });

    it('reads the clock once and uses that moment for both createdAt and the execution date', async () => {
      const { service, clock, calendar, orderFactory } = buildService();

      await service.split(request);

      expect(clock.now).toHaveBeenCalledTimes(1);
      expect(calendar.executionTimeFor).toHaveBeenCalledWith(NOW);
      expect(orderFactory.create).toHaveBeenCalledWith(
        expect.objectContaining({ createdAt: NOW, executesAt: EXECUTION_DATE }),
      );
    });

    it('hands every calculated line, in portfolio order, to the order factory', async () => {
      const { service, orderFactory } = buildService();

      await service.split(request);

      expect(orderFactory.create).toHaveBeenCalledWith({
        orderType: OrderType.BUY,
        totalAmount: new Decimal(100),
        executesAt: EXECUTION_DATE,
        createdAt: NOW,
        timeZone: 'America/New_York',
        lines: [
          {
            symbol: 'AAPL',
            weight: 60,
            quote: AAPL_QUOTE,
            amount: new Decimal('60.00'),
            quantity: new Decimal('0.323'),
          },
          { symbol: 'TSLA', weight: 40, quote: TSLA_QUOTE, amount: new Decimal('40.00'), quantity: new Decimal('0.4') },
        ],
      });
    });

    it("records the user's time zone when the request names one", async () => {
      const { service, orderFactory } = buildService();

      await service.split({ ...request, timeZone: 'Asia/Kolkata' });

      expect(orderFactory.create).toHaveBeenCalledWith(expect.objectContaining({ timeZone: 'Asia/Kolkata' }));
    });

    it('passes a SELL order type through unchanged', async () => {
      const { service, orderFactory } = buildService();

      await service.split({ ...request, orderType: OrderType.SELL });

      expect(orderFactory.create).toHaveBeenCalledWith(expect.objectContaining({ orderType: OrderType.SELL }));
    });

    it('saves the order the factory built, and returns it', async () => {
      const { service, repository } = buildService();

      const order = await service.split(request);

      expect(order).toBe(BUILT_ORDER);
      expect(repository.save).toHaveBeenCalledWith(BUILT_ORDER);
    });

    it('does not change the request it is given', async () => {
      const { service } = buildService();
      const frozen = Object.freeze({
        ...request,
        portfolio: Object.freeze(request.portfolio.map((item) => Object.freeze({ ...item }))),
      });

      await expect(service.split(frozen)).resolves.toBe(BUILT_ORDER);
    });

    it('refuses the order, and builds and saves nothing, when every line rounds down to 0 shares', async () => {
      const { service, quantityCalculator, orderFactory, repository } = buildService();
      quantityCalculator.calculate.mockReturnValue(new Decimal(0));

      const result = service.split(request);

      await expect(result).rejects.toBeInstanceOf(ValidationError);
      await expect(result).rejects.toThrow('Amount is too small to buy any shares');
      expect(orderFactory.create).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('still saves the order when only some lines round down to 0 shares', async () => {
      const { service, quantityCalculator, repository } = buildService();
      quantityCalculator.calculate.mockReturnValueOnce(new Decimal(0)).mockReturnValueOnce(new Decimal('0.4'));

      await expect(service.split(request)).resolves.toBe(BUILT_ORDER);
      expect(repository.save).toHaveBeenCalledWith(BUILT_ORDER);
    });

    it('builds and saves nothing when a price cannot be fetched', async () => {
      const { service, priceProvider, orderFactory, repository } = buildService();
      priceProvider.getPrice.mockRejectedValueOnce(new Error('market data unavailable'));

      await expect(service.split(request)).rejects.toThrow('market data unavailable');

      expect(orderFactory.create).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('fails when the order cannot be saved', async () => {
      const { service, repository } = buildService();
      repository.save.mockRejectedValueOnce(new Error('storage full'));

      await expect(service.split(request)).rejects.toThrow('storage full');
    });
  });

  describe('getById', () => {
    it('returns the order the repository finds', async () => {
      const { service, repository } = buildService();
      repository.findById.mockResolvedValueOnce(BUILT_ORDER);

      await expect(service.getById('order-1')).resolves.toBe(BUILT_ORDER);
      expect(repository.findById).toHaveBeenCalledWith('order-1');
    });

    it('throws NotFoundError when the repository has no such order', async () => {
      const { service } = buildService();

      await expect(service.getById('missing')).rejects.toThrow(new NotFoundError('Order', 'missing'));
    });
  });

  describe('list', () => {
    it('passes the query to the repository and returns its page', async () => {
      const { service, repository } = buildService();
      const page: Page<Order> = { data: [BUILT_ORDER], page: 2, limit: 1, total: 2 };
      repository.findAll.mockResolvedValueOnce(page);
      const query = { page: 2, limit: 1, orderType: OrderType.BUY };

      await expect(service.list(query)).resolves.toBe(page);
      expect(repository.findAll).toHaveBeenCalledWith(query);
    });
  });
});
