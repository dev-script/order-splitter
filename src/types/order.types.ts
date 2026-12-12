export enum OrderType {
  BUY = 'BUY',
  SELL = 'SELL',
}

/** Where the price used for a line came from. */
export enum PriceSource {
  DEFAULT = 'DEFAULT',
  PARTNER = 'PARTNER',
}

export const CURRENCY = 'USD';

/** One entry of the partner's model portfolio, as received (already validated). */
export interface PortfolioItem {
  readonly symbol: string;
  /** Percentage, e.g. 60 means 60%. */
  readonly weight: number;
  /** Optional partner price; overrides the default price when present. */
  readonly price?: number;
}

/** A validated request to split an order across a portfolio. */
export interface SplitOrderRequest {
  readonly orderType: OrderType;
  /** Total order value in USD. */
  readonly amount: number;
  readonly portfolio: readonly PortfolioItem[];
}

/**
 * One stock's share of an order.
 * Money and quantities are pre-formatted decimal strings so they serialise exactly.
 */
export interface OrderLine {
  readonly symbol: string;
  readonly weight: string;
  readonly priceUsed: string;
  readonly priceSource: PriceSource;
  readonly amount: string;
  readonly quantity: string;
}

/** A split order as stored in history and returned by the API. */
export interface Order {
  readonly id: string;
  readonly orderType: OrderType;
  readonly totalAmount: string;
  readonly currency: typeof CURRENCY;
  /** ISO timestamp of the trading day (00:00 UTC) the order executes on. */
  readonly executionDate: string;
  /** ISO timestamp of when the order was received. */
  readonly createdAt: string;
  readonly lines: readonly OrderLine[];
  /** Cash not spent because quantities are floored. */
  readonly unallocatedAmount: string;
}
