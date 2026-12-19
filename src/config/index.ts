import Decimal from 'decimal.js';
import { z } from 'zod';
import { TimeZone } from '../utils/time-zone';

export const MAX_QUANTITY_DECIMAL_PLACES = 10;

/** A time on a 24-hour clock, e.g. 09:30 is { hour: 9, minute: 30 }. */
export interface TimeOfDay {
  readonly hour: number;
  readonly minute: number;
}

export interface TradingHours {
  readonly opensAt: TimeOfDay;
  readonly closesAt: TimeOfDay;
}

/** When the market trades: its opening hours on its own wall clock, in its own time zone. */
export interface MarketConfig extends TradingHours {
  /** IANA name, e.g. America/New_York (handles EST and EDT). */
  readonly timeZone: string;
}

export interface AppConfig {
  readonly port: number;
  /** How many decimal places a share quantity keeps (extra digits are floored away). */
  readonly quantityDecimalPlaces: number;
  /** Price used for a stock when the partner does not send one. */
  readonly defaultStockPrice: Decimal;
  readonly market: MarketConfig;
}

const timeOfDay = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'must be a 24-hour time HH:MM, e.g. 09:30' });

function toTimeOfDay(value: string): TimeOfDay {
  const [hour, minute] = value.split(':').map(Number);
  return { hour, minute };
}

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    QUANTITY_DECIMAL_PLACES: z.coerce.number().int().min(0).max(MAX_QUANTITY_DECIMAL_PLACES).default(3),
    // Kept as a string until it becomes a Decimal, so the price never passes through a JS float.
    DEFAULT_STOCK_PRICE: z
      .string()
      .trim()
      // abort: the > 0 check below can only run on a string that is a valid number.
      .regex(/^\d+(\.\d+)?$/, {
        error: 'must be a positive decimal number, e.g. 100 or 99.5',
        abort: true,
      })
      .refine((value) => new Decimal(value).gt(0), { error: 'must be greater than 0' })
      .default('100'),
    MARKET_TIME_ZONE: z
      .string()
      .trim()
      .refine((name) => TimeZone.isValid(name), { error: 'must be an IANA time zone name, e.g. America/New_York' })
      .default('America/New_York'),
    MARKET_OPENS_AT: timeOfDay.default('09:30'),
    MARKET_CLOSES_AT: timeOfDay.default('16:00'),
  })
  // "HH:MM" strings of equal length compare correctly as text.
  .refine((env) => env.MARKET_OPENS_AT < env.MARKET_CLOSES_AT, {
    error: 'must be later than MARKET_OPENS_AT',
    path: ['MARKET_CLOSES_AT'],
  });

/** A variable set to an empty string (e.g. `PORT=` in a template) counts as not set, so its default applies. */
function withoutBlankValues(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined && value.trim() !== ''));
}

/**
 * Reads and validates configuration once at startup.
 * Throws with every problem listed if the environment is invalid.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(withoutBlankValues(env));
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }

  const parsed = result.data;
  return Object.freeze({
    port: parsed.PORT,
    quantityDecimalPlaces: parsed.QUANTITY_DECIMAL_PLACES,
    defaultStockPrice: new Decimal(parsed.DEFAULT_STOCK_PRICE),
    market: Object.freeze({
      timeZone: parsed.MARKET_TIME_ZONE,
      opensAt: Object.freeze(toTimeOfDay(parsed.MARKET_OPENS_AT)),
      closesAt: Object.freeze(toTimeOfDay(parsed.MARKET_CLOSES_AT)),
    }),
  });
}
