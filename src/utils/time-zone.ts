const MS_PER_MINUTE = 60_000;

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/** What a wall clock in some time zone shows. `month` is 1-12. */
export interface LocalDateTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

/**
 * Converts between UTC moments and wall-clock time in one IANA time zone (e.g. America/New_York).
 * Uses the built-in Intl time zone data, so daylight saving changes are handled without a library.
 */
export class TimeZone {
  private readonly formatter: Intl.DateTimeFormat;

  constructor(readonly name: string) {
    if (!TimeZone.isValid(name)) {
      throw new Error(`Unknown time zone: ${name}`);
    }
    this.formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: name,
      // h23 gives 00-23; without it some Node versions show midnight as "24".
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  }

  static isValid(name: string): boolean {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: name });
      return true;
    } catch {
      return false;
    }
  }

  /** What the clocks in this zone show at the given moment. */
  localTimeOf(moment: Date): LocalDateTime {
    const parts = this.formatter.formatToParts(moment);
    const read = (type: Intl.DateTimeFormatPartTypes): number =>
      Number(parts.find((part) => part.type === type)?.value);
    return {
      year: read('year'),
      month: read('month'),
      day: read('day'),
      hour: read('hour'),
      minute: read('minute'),
      second: read('second'),
    };
  }

  /**
   * The moment as an ISO 8601 string in this zone's local time, with its offset from UTC,
   * e.g. 2026-12-21T20:00:00.000+05:30. It still names the same moment as the UTC string.
   */
  formatIso(moment: Date): string {
    const local = this.localTimeOf(moment);
    const offsetMinutes = Math.round(this.offsetAt(moment.getTime()) / MS_PER_MINUTE);
    const sign = offsetMinutes < 0 ? '-' : '+';
    const offset = Math.abs(offsetMinutes);
    const date = `${pad(local.year, 4)}-${pad(local.month)}-${pad(local.day)}`;
    const time = `${pad(local.hour)}:${pad(local.minute)}:${pad(local.second)}.${pad(moment.getUTCMilliseconds(), 3)}`;
    return `${date}T${time}${sign}${pad(Math.floor(offset / 60))}:${pad(offset % 60)}`;
  }

  /** The UTC moment at which the clocks in this zone show the given local time. */
  toUtc(local: Omit<LocalDateTime, 'second'>): Date {
    const wallClockAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
    // The offset depends on the moment itself (daylight saving), so guess once, then correct with the offset there.
    const guess = wallClockAsUtc - this.offsetAt(wallClockAsUtc);
    return new Date(wallClockAsUtc - this.offsetAt(guess));
  }

  /** How far this zone's clocks are ahead of UTC at the given moment, in milliseconds. */
  private offsetAt(epochMs: number): number {
    const local = this.localTimeOf(new Date(epochMs));
    const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    return localAsUtc - Math.floor(epochMs / 1000) * 1000;
  }
}
