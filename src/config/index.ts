import Decimal from 'decimal.js';
import { z } from 'zod';

export const MAX_QUANTITY_DECIMAL_PLACES = 10;

export interface AppConfig {
  readonly port: number;
  /** How many decimal places a share quantity keeps (extra digits are floored away). */
  readonly quantityDecimalPlaces: number;
  /** Price used for a stock when the partner does not send one. */
  readonly defaultStockPrice: Decimal;
}

const envSchema = z.object({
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
  });
}
