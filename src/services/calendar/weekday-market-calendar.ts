import type { TradingHours } from '../../config';
import type { TimeZone } from '../../utils/time-zone';
import type { MarketCalendar } from './market-calendar.interface';

const SUNDAY = 0;
const SATURDAY = 6;
const MINUTES_PER_HOUR = 60;

/** A calendar date with no time, kept as a Date at 00:00 UTC so Date.UTC can roll over months and years. */
type CalendarDay = Date;

/**
 * Market open Monday to Friday between the opening and closing time, in the market's own time zone.
 * Holidays are not known to this calendar.
 */
export class WeekdayMarketCalendar implements MarketCalendar {
  private readonly opensAtMinute: number;
  private readonly closesAtMinute: number;

  constructor(
    private readonly timeZone: TimeZone,
    private readonly hours: TradingHours,
  ) {
    this.opensAtMinute = hours.opensAt.hour * MINUTES_PER_HOUR + hours.opensAt.minute;
    this.closesAtMinute = hours.closesAt.hour * MINUTES_PER_HOUR + hours.closesAt.minute;
    if (this.opensAtMinute >= this.closesAtMinute) {
      throw new Error('The market must open before it closes');
    }
  }

  executionTimeFor(receivedAt: Date): Date {
    if (Number.isNaN(receivedAt.getTime())) {
      throw new Error('Invalid date');
    }

    const local = this.timeZone.localTimeOf(receivedAt);
    const minuteOfDay = local.hour * MINUTES_PER_HOUR + local.minute;
    const today: CalendarDay = new Date(Date.UTC(local.year, local.month - 1, local.day));
    const isTradingDay = !this.isWeekend(today);

    if (isTradingDay && minuteOfDay >= this.opensAtMinute && minuteOfDay < this.closesAtMinute) {
      return new Date(receivedAt.getTime());
    }

    // Before the opening time on a trading day it opens later today; otherwise on the next trading day.
    let day = isTradingDay && minuteOfDay < this.opensAtMinute ? today : this.nextDay(today);
    while (this.isWeekend(day)) {
      day = this.nextDay(day);
    }
    return this.timeZone.toUtc({
      year: day.getUTCFullYear(),
      month: day.getUTCMonth() + 1,
      day: day.getUTCDate(),
      ...this.hours.opensAt,
    });
  }

  private isWeekend(day: CalendarDay): boolean {
    const weekday = day.getUTCDay();
    return weekday === SATURDAY || weekday === SUNDAY;
  }

  private nextDay(day: CalendarDay): CalendarDay {
    return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1));
  }
}
