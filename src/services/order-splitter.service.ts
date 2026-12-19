import Decimal from 'decimal.js';
import type { OrderQuery, OrderRepository, Page } from '../repositories/order.repository';
import type { Order, SplitOrderRequest } from '../types/order.types';
import { NotFoundError, ValidationError } from '../utils/errors';
import type { AmountAllocator } from './amount-allocator';
import type { MarketCalendar } from './calendar/market-calendar.interface';
import type { Clock } from './clock';
import type { OrderFactory, OrderLineDraft } from './order-factory';
import type { PriceProvider } from './pricing/price-provider.interface';
import type { QuantityCalculator } from './quantity-calculator';

export interface OrderSplitterDependencies {
  readonly clock: Clock;
  readonly calendar: MarketCalendar;
  readonly priceProvider: PriceProvider;
  readonly quantityCalculator: QuantityCalculator;
  readonly allocator: AmountAllocator;
  /** Only `create` is needed; a narrow type also lets tests pass a plain fake instead of the class. */
  readonly orderFactory: Pick<OrderFactory, 'create'>;
  readonly repository: OrderRepository;
  /** The user's time zone when the request does not name one. */
  readonly defaultTimeZone: string;
}

/** Splits orders across a portfolio and gives access to order history. Coordinates only: no maths here. */
export class OrderSplitterService {
  constructor(private readonly deps: OrderSplitterDependencies) {}

  async split(request: SplitOrderRequest): Promise<Order> {
    const { clock, calendar, priceProvider, quantityCalculator, allocator, orderFactory, repository } = this.deps;

    // Read the time once, so createdAt and the execution date describe the same moment.
    const now = clock.now();
    const totalAmount = new Decimal(request.amount);
    const amounts = allocator.allocate(
      totalAmount,
      request.portfolio.map((item) => new Decimal(item.weight)),
    );
    const quotes = await Promise.all(request.portfolio.map((item) => priceProvider.getPrice(item)));

    const lines: OrderLineDraft[] = request.portfolio.map((item, index) => ({
      symbol: item.symbol,
      weight: item.weight,
      quote: quotes[index],
      amount: amounts[index],
      quantity: quantityCalculator.calculate(amounts[index], quotes[index].price),
    }));
    this.ensureSomethingToTrade(lines);

    const order = orderFactory.create({
      orderType: request.orderType,
      totalAmount,
      lines,
      executesAt: calendar.executionTimeFor(now),
      createdAt: now,
      timeZone: request.timeZone ?? this.deps.defaultTimeZone,
    });
    await repository.save(order);
    return order;
  }

  /** An order where every line rounds down to 0 shares would trade nothing, so it is refused instead of saved. */
  private ensureSomethingToTrade(lines: readonly OrderLineDraft[]): void {
    if (lines.every((line) => line.quantity.isZero())) {
      throw new ValidationError('Amount is too small to buy any shares', [
        {
          path: 'amount',
          message: 'At these prices every stock rounds down to 0 shares. Increase the amount to place this order.',
        },
      ]);
    }
  }

  async getById(id: string): Promise<Order> {
    const order = await this.deps.repository.findById(id);
    if (!order) {
      throw new NotFoundError('Order', id);
    }
    return order;
  }

  list(query: OrderQuery): Promise<Page<Order>> {
    return this.deps.repository.findAll(query);
  }
}
