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
  /** The user's IANA time zone, e.g. Asia/Kolkata. Only changes how times are shown, never when an order runs. */
  readonly timeZone?: string;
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

/** A split order as stored in history. Every time is a UTC ISO string. */
export interface Order {
  readonly id: string;
  readonly orderType: OrderType;
  readonly totalAmount: string;
  readonly currency: typeof CURRENCY;
  /** ISO timestamp (UTC) of the moment the order executes: when it was received if the market was open, else the next market open. */
  readonly executesAt: string;
  /** ISO timestamp of when the order was received. */
  readonly createdAt: string;
  /** The user's IANA time zone, used to show the times above as local times. */
  readonly timeZone: string;
  readonly lines: readonly OrderLine[];
  /** Cash not spent because quantities are floored. */
  readonly unallocatedAmount: string;
}

/** An order as the API returns it: the stored UTC times, plus the same moments in the user's time zone. */
export interface OrderResponse extends Order {
  readonly local: {
    readonly executesAt: string;
    readonly createdAt: string;
  };
}
