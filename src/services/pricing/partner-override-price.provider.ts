import Decimal from 'decimal.js';
import { PriceSource } from '../../types/order.types';
import type { PriceProvider, PriceQuote, PriceRequest } from './price-provider.interface';

/**
 * Uses the partner's price when one is sent; otherwise asks the wrapped provider.
 * Decorator: same interface as what it wraps, so callers cannot tell the difference.
 */
export class PartnerOverridePriceProvider implements PriceProvider {
  constructor(private readonly fallback: PriceProvider) {}

  async getPrice(request: PriceRequest): Promise<PriceQuote> {
    if (request.price === undefined) {
      return this.fallback.getPrice(request);
    }
    return { price: new Decimal(request.price), source: PriceSource.PARTNER };
  }
}
