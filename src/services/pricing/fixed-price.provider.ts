import type Decimal from 'decimal.js';
import { PriceSource } from '../../types/order.types';
import type { PriceProvider, PriceQuote, PriceRequest } from './price-provider.interface';

/** Prices every stock at one configured default price. */
export class FixedPriceProvider implements PriceProvider {
  private readonly quote: PriceQuote;

  constructor(defaultPrice: Decimal) {
    if (defaultPrice.lte(0)) {
      throw new Error('Default price must be greater than 0');
    }
    this.quote = Object.freeze({ price: defaultPrice, source: PriceSource.DEFAULT });
  }

  async getPrice(_request: PriceRequest): Promise<PriceQuote> {
    return this.quote;
  }
}
