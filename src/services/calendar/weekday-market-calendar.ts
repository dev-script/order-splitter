import type { MarketCalendar } from './market-calendar.interface';

const SUNDAY = 0;
const SATURDAY = 6;

/** Market open Monday to Friday. Holidays are not known to this calendar. */
export class WeekdayMarketCalendar implements MarketCalendar {
  tradingDayOnOrAfter(date: Date): Date {
    if (Number.isNaN(date.getTime())) {
      throw new Error('Invalid date');
    }

    let day = this.startOfUtcDay(date, 0);
    while (this.isWeekend(day)) {
      day = this.startOfUtcDay(day, 1);
    }
    return day;
  }

  private isWeekend(date: Date): boolean {
    const weekday = date.getUTCDay();
    return weekday === SATURDAY || weekday === SUNDAY;
  }

  /** A new Date at 00:00 UTC, `daysToAdd` days after `date`. Date.UTC rolls over months and years. */
  private startOfUtcDay(date: Date, daysToAdd: number): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + daysToAdd));
  }
}
