import Decimal from 'decimal.js';
import { CURRENCY, Order, OrderLine, OrderType } from '../types/order.types';
import { PreciseDecimal } from '../utils/precise-decimal';
import type { PriceQuote } from './pricing/price-provider.interface';

export type IdGenerator = () => string;

/** One line as calculated, before formatting. */
export interface OrderLineDraft {
  readonly symbol: string;
  readonly weight: number;
  readonly quote: PriceQuote;
  readonly amount: Decimal;
  readonly quantity: Decimal;
}

/** Everything calculated for an order, before it gets an id and is formatted. */
export interface OrderDraft {
  readonly orderType: OrderType;
  readonly totalAmount: Decimal;
  readonly lines: readonly OrderLineDraft[];
  readonly executesAt: Date;
  readonly createdAt: Date;
  readonly timeZone: string;
}

const MONEY_DECIMALS = 2;

/** Builds the final Order: assigns an id, formats numbers as strings and derives unallocated cash. */
export class OrderFactory {
  constructor(private readonly generateId: IdGenerator) {}

  create(draft: OrderDraft): Order {
    return {
      id: this.generateId(),
      orderType: draft.orderType,
      totalAmount: draft.totalAmount.toFixed(MONEY_DECIMALS),
      currency: CURRENCY,
      executesAt: draft.executesAt.toISOString(),
      createdAt: draft.createdAt.toISOString(),
      timeZone: draft.timeZone,
      lines: draft.lines.map((line) => this.toOrderLine(line)),
      // Rounded down: never report more unspent cash than there really is.
      unallocatedAmount: this.unallocated(draft.lines).toFixed(MONEY_DECIMALS, Decimal.ROUND_DOWN),
    };
  }

  private toOrderLine(line: OrderLineDraft): OrderLine {
    // toFixed() with no argument prints every digit and never uses exponent notation (1e-7).
    return {
      symbol: line.symbol,
      weight: new Decimal(line.weight).toFixed(),
      priceUsed: line.quote.price.toFixed(),
      priceSource: line.quote.source,
      amount: line.amount.toFixed(MONEY_DECIMALS),
      quantity: line.quantity.toFixed(),
    };
  }

  /** Sum over lines of (target amount - cost of the floored quantity). */
  private unallocated(lines: readonly OrderLineDraft[]): Decimal {
    return lines.reduce(
      (sum, line) => sum.plus(line.amount).minus(new PreciseDecimal(line.quantity).times(line.quote.price)),
      new PreciseDecimal(0),
    );
  }
}
