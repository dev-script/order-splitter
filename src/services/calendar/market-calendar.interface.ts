/** Decides when the market is open. */
export interface MarketCalendar {
  /**
   * The moment (in UTC) an order received at `receivedAt` executes: `receivedAt` itself if the market is open,
   * otherwise the next time the market opens.
   */
  executionTimeFor(receivedAt: Date): Date;
}
