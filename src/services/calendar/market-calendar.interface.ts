/** Decides which days the market is open. */
export interface MarketCalendar {
  /**
   * The trading day on which an order received at `date` executes:
   * the same day if the market is open, otherwise the next open day. Returned at 00:00 UTC.
   */
  tradingDayOnOrAfter(date: Date): Date;
}
