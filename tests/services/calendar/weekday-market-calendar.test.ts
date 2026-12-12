import { WeekdayMarketCalendar } from '../../../src/services/calendar/weekday-market-calendar';

const calendar = new WeekdayMarketCalendar();
const tradingDay = (iso: string): string => calendar.tradingDayOnOrAfter(new Date(iso)).toISOString();

describe('WeekdayMarketCalendar', () => {
  it.each([
    ['Monday', '2026-12-07T09:15:00.000Z', '2026-12-07T00:00:00.000Z'],
    ['Tuesday', '2026-12-08T12:00:00.000Z', '2026-12-08T00:00:00.000Z'],
    ['Wednesday', '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z'],
    ['Thursday', '2026-12-10T18:30:00.000Z', '2026-12-10T00:00:00.000Z'],
    ['Friday', '2026-12-11T15:30:00.000Z', '2026-12-11T00:00:00.000Z'],
  ])('keeps a %s on the same day, at 00:00 UTC', (_day, input, expected) => {
    expect(tradingDay(input)).toBe(expected);
  });

  it('keeps the last millisecond of Friday on Friday', () => {
    expect(tradingDay('2026-12-11T23:59:59.999Z')).toBe('2026-12-11T00:00:00.000Z');
  });

  it('rolls Saturday to Monday', () => {
    expect(tradingDay('2026-12-12T10:00:00.000Z')).toBe('2026-12-14T00:00:00.000Z');
  });

  it('rolls Sunday to Monday', () => {
    expect(tradingDay('2026-12-13T23:59:59.999Z')).toBe('2026-12-14T00:00:00.000Z');
  });

  it('rolls across a month boundary (Sat 31 Oct -> Mon 2 Nov)', () => {
    expect(tradingDay('2026-10-31T12:00:00.000Z')).toBe('2026-11-02T00:00:00.000Z');
  });

  it('rolls across a month boundary from Sunday (Sun 31 May -> Mon 1 Jun)', () => {
    expect(tradingDay('2026-05-31T12:00:00.000Z')).toBe('2026-06-01T00:00:00.000Z');
  });

  it('rolls across a year boundary (Sat 31 Dec 2022 -> Mon 2 Jan 2023)', () => {
    expect(tradingDay('2022-12-31T12:00:00.000Z')).toBe('2023-01-02T00:00:00.000Z');
  });

  it('does not change the date it is given', () => {
    const input = new Date('2026-12-12T10:00:00.000Z');

    calendar.tradingDayOnOrAfter(input);

    expect(input.toISOString()).toBe('2026-12-12T10:00:00.000Z');
  });

  it('rejects an invalid date', () => {
    expect(() => calendar.tradingDayOnOrAfter(new Date('not a date'))).toThrow('Invalid date');
  });
});
