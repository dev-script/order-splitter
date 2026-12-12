import type Decimal from 'decimal.js';
import type { PortfolioItem, PriceSource } from '../../types/order.types';

/** Only what pricing needs from a portfolio item: the symbol and an optional partner price. */
export type PriceRequest = Pick<PortfolioItem, 'symbol' | 'price'>;

export interface PriceQuote {
  readonly price: Decimal;
  readonly source: PriceSource;
}

/**
 * A source of stock prices.
 * Async so that a real market-data provider (a network call) fits the same contract.
 */
export interface PriceProvider {
  getPrice(request: PriceRequest): Promise<PriceQuote>;
}
