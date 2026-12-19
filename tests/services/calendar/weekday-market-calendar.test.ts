import { WeekdayMarketCalendar } from '../../../src/services/calendar/weekday-market-calendar';
import { TimeZone } from '../../../src/utils/time-zone';

// New York Stock Exchange hours. In December New York is UTC-5, so 09:30 is 14:30Z and 16:00 is 21:00Z.
// December 2026: Friday 11, Saturday 12, Sunday 13, Monday 14, Tuesday 15.
const nyse = new WeekdayMarketCalendar(new TimeZone('America/New_York'), {
  opensAt: { hour: 9, minute: 30 },
  closesAt: { hour: 16, minute: 0 },
});
const executesAt = (iso: string): string => nyse.executionTimeFor(new Date(iso)).toISOString();

describe('WeekdayMarketCalendar', () => {
  describe('while the market is open', () => {
    it.each([
      ['at the opening time', '2026-12-14T14:30:00.000Z'],
      ['mid-morning', '2026-12-14T15:00:00.000Z'],
      ['one second before closing', '2026-12-14T20:59:59.000Z'],
      ['on a Friday afternoon', '2026-12-11T20:00:00.000Z'],
    ])('executes immediately (%s)', (_case, received) => {
      expect(executesAt(received)).toBe(received);
    });
  });

  describe('while the market is closed', () => {
    it.each([
      ['Monday before the open', '2026-12-14T14:29:59.000Z', '2026-12-14T14:30:00.000Z'],
      ['Monday at the closing time', '2026-12-14T21:00:00.000Z', '2026-12-15T14:30:00.000Z'],
      ['Monday evening in New York (already Tuesday in UTC)', '2026-12-15T01:00:00.000Z', '2026-12-15T14:30:00.000Z'],
      ['Friday after the close', '2026-12-11T21:00:00.000Z', '2026-12-14T14:30:00.000Z'],
      ['Friday evening in New York (already Saturday in UTC)', '2026-12-12T01:00:00.000Z', '2026-12-14T14:30:00.000Z'],
      ['Saturday 3pm UTC', '2026-12-12T15:00:00.000Z', '2026-12-14T14:30:00.000Z'],
      ['Sunday night in New York (already Monday in UTC)', '2026-12-14T03:00:00.000Z', '2026-12-14T14:30:00.000Z'],
    ])('waits for the next opening time (%s)', (_case, received, expected) => {
      expect(executesAt(received)).toBe(expected);
    });
  });

  describe('daylight saving', () => {
    it('opens at 13:30Z in summer (New York is UTC-4)', () => {
      expect(executesAt('2026-07-13T12:00:00.000Z')).toBe('2026-07-13T13:30:00.000Z');
    });

    it('uses the new offset over the weekend the clocks go forward (Sat 7 Mar -> Mon 9 Mar)', () => {
      expect(executesAt('2026-03-07T15:00:00.000Z')).toBe('2026-03-09T13:30:00.000Z');
    });

    it('uses the new offset over the weekend the clocks go back (Fri 30 Oct -> Mon 2 Nov)', () => {
      expect(executesAt('2026-10-30T21:00:00.000Z')).toBe('2026-11-02T14:30:00.000Z');
    });
  });

  it('rolls across a month boundary (Sat 31 Oct -> Mon 2 Nov)', () => {
    expect(executesAt('2026-10-31T12:00:00.000Z')).toBe('2026-11-02T14:30:00.000Z');
  });

  it('rolls across a year boundary (Sat 31 Dec 2022 -> Mon 2 Jan 2023)', () => {
    expect(executesAt('2022-12-31T12:00:00.000Z')).toBe('2023-01-02T14:30:00.000Z');
  });

  it('works for any market time zone and hours (Mumbai, 09:15-15:30, UTC+5:30)', () => {
    const mumbai = new WeekdayMarketCalendar(new TimeZone('Asia/Kolkata'), {
      opensAt: { hour: 9, minute: 15 },
      closesAt: { hour: 15, minute: 30 },
    });

    expect(mumbai.executionTimeFor(new Date('2026-12-12T06:00:00.000Z')).toISOString()).toBe(
      '2026-12-14T03:45:00.000Z',
    );
  });

  it('returns a new Date and does not change the one it is given', () => {
    const input = new Date('2026-12-14T15:00:00.000Z');

    const result = nyse.executionTimeFor(input);

    expect(result).not.toBe(input);
    expect(input.toISOString()).toBe('2026-12-14T15:00:00.000Z');
  });

  it('rejects an invalid date', () => {
    expect(() => nyse.executionTimeFor(new Date('not a date'))).toThrow('Invalid date');
  });

  it.each([
    ['closes before it opens', { hour: 16, minute: 0 }, { hour: 9, minute: 30 }],
    ['opens and closes at the same time', { hour: 9, minute: 30 }, { hour: 9, minute: 30 }],
  ])('refuses trading hours that %s', (_case, opensAt, closesAt) => {
    expect(() => new WeekdayMarketCalendar(new TimeZone('UTC'), { opensAt, closesAt })).toThrow(
      'The market must open before it closes',
    );
  });
});
