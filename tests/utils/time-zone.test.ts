import { TimeZone } from '../../src/utils/time-zone';

describe('TimeZone', () => {
  const newYork = new TimeZone('America/New_York');

  describe('localTimeOf', () => {
    it('shows New York winter time (EST, UTC-5)', () => {
      expect(newYork.localTimeOf(new Date('2026-12-14T14:30:15Z'))).toEqual({
        year: 2026,
        month: 12,
        day: 14,
        hour: 9,
        minute: 30,
        second: 15,
      });
    });

    it('shows New York summer time (EDT, UTC-4)', () => {
      expect(newYork.localTimeOf(new Date('2026-07-13T13:30:00Z'))).toMatchObject({ hour: 9, minute: 30 });
    });

    it('can be on the day before the UTC date', () => {
      expect(newYork.localTimeOf(new Date('2026-12-12T01:00:00Z'))).toMatchObject({ day: 11, hour: 20 });
    });

    it('shows midnight as hour 0, not 24', () => {
      expect(newYork.localTimeOf(new Date('2026-12-14T05:00:00Z'))).toMatchObject({ day: 14, hour: 0 });
    });
  });

  describe('toUtc', () => {
    it.each([
      ['New York winter', 'America/New_York', { year: 2026, month: 12, day: 14 }, '2026-12-14T14:30:00.000Z'],
      ['New York summer', 'America/New_York', { year: 2026, month: 7, day: 13 }, '2026-07-13T13:30:00.000Z'],
      [
        'a half-hour offset (India, UTC+5:30)',
        'Asia/Kolkata',
        { year: 2026, month: 12, day: 14 },
        '2026-12-14T04:00:00.000Z',
      ],
      ['UTC', 'UTC', { year: 2026, month: 12, day: 14 }, '2026-12-14T09:30:00.000Z'],
    ])('converts 09:30 local time in %s', (_case, zone, date, expected) => {
      expect(new TimeZone(zone).toUtc({ ...date, hour: 9, minute: 30 }).toISOString()).toBe(expected);
    });

    it('uses the offset in force on that day, on the Monday after clocks go forward', () => {
      expect(newYork.toUtc({ year: 2026, month: 3, day: 9, hour: 9, minute: 30 }).toISOString()).toBe(
        '2026-03-09T13:30:00.000Z',
      );
    });

    it('uses the offset in force on that day, on the Monday after clocks go back', () => {
      expect(newYork.toUtc({ year: 2026, month: 11, day: 2, hour: 9, minute: 30 }).toISOString()).toBe(
        '2026-11-02T14:30:00.000Z',
      );
    });
  });

  describe('formatIso', () => {
    it.each([
      ['New York winter', 'America/New_York', '2026-12-21T14:30:00.000Z', '2026-12-21T09:30:00.000-05:00'],
      ['New York summer', 'America/New_York', '2026-07-13T13:30:00.000Z', '2026-07-13T09:30:00.000-04:00'],
      ['India, a half-hour offset', 'Asia/Kolkata', '2026-12-21T14:30:00.000Z', '2026-12-21T20:00:00.000+05:30'],
      ['UTC', 'UTC', '2026-12-21T14:30:00.123Z', '2026-12-21T14:30:00.123+00:00'],
      ['a different local date', 'Pacific/Auckland', '2026-12-21T14:30:00.000Z', '2026-12-22T03:30:00.000+13:00'],
    ])('shows the moment in local time with its offset (%s)', (_case, zone, utc, expected) => {
      const formatted = new TimeZone(zone).formatIso(new Date(utc));

      expect(formatted).toBe(expected);
      expect(new Date(formatted).toISOString()).toBe(new Date(utc).toISOString());
    });
  });

  it('keeps the name exactly as given (Intl would rename Asia/Kolkata to the old Asia/Calcutta)', () => {
    expect(new TimeZone('Asia/Kolkata').name).toBe('Asia/Kolkata');
  });

  it.each(['America/New_York', 'Asia/Kolkata', 'UTC'])('accepts %s', (name) => {
    expect(TimeZone.isValid(name)).toBe(true);
  });

  it.each(['', 'Mars/Olympus', 'New York'])('rejects %p', (name) => {
    expect(TimeZone.isValid(name)).toBe(false);
    expect(() => new TimeZone(name)).toThrow(`Unknown time zone: ${name}`);
  });
});
