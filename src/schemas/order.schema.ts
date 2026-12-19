import Decimal from 'decimal.js';
import { z } from 'zod';
import { OrderType } from '../types/order.types';
import { PreciseDecimal } from '../utils/precise-decimal';
import { TimeZone } from '../utils/time-zone';

const MAX_ORDER_AMOUNT = 1_000_000_000_000;
const MAX_PRICE = 10_000_000;
const MAX_PRICE_DECIMALS = 6;
const MAX_PORTFOLIO_SIZE = 100;
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;
const WEIGHT_TOTAL = 100;
const WEIGHT_TOLERANCE = 0.001;

/** Ticker style: letters and digits, plus "." or "-" for share classes such as BRK.B. */
const SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;

/** Decimal reads a number's shortest form ("10.005"), so this counts the digits the client actually sent. */
const hasAtMostDecimals = (places: number) => (value: number) => new Decimal(value).decimalPlaces() <= places;

const portfolioItemSchema = z.strictObject({
  // trim and toUpperCase run before the pattern, so " brk.b " is checked (and stored) as "BRK.B".
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(SYMBOL_PATTERN, 'Symbol must be 1-12 letters or digits, optionally with "." or "-"'),
  weight: z
    .number()
    .positive('Weight must be greater than 0')
    .max(WEIGHT_TOTAL, `Weight must be at most ${WEIGHT_TOTAL}`),
  // Bounded so a price like 1e-300 cannot produce an absurd, hundreds-of-digits quantity.
  price: z
    .number()
    .positive('Price must be greater than 0')
    .max(MAX_PRICE, `Price must be at most ${MAX_PRICE}`)
    .refine(hasAtMostDecimals(MAX_PRICE_DECIMALS), `Price must have at most ${MAX_PRICE_DECIMALS} decimal places`)
    .optional(),
});

type PortfolioItemInput = z.infer<typeof portfolioItemSchema>;

/** Rules that need the whole portfolio: weights add up to 100, and each symbol appears once. */
function checkPortfolio(items: PortfolioItemInput[], ctx: z.RefinementCtx): void {
  const weightSum = items.reduce((sum, item) => sum.plus(item.weight), new PreciseDecimal(0));
  if (weightSum.minus(WEIGHT_TOTAL).abs().gt(WEIGHT_TOLERANCE)) {
    ctx.addIssue({ code: 'custom', message: `Weights must add up to ${WEIGHT_TOTAL} (got ${weightSum.toString()})` });
  }

  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.symbol)) {
      ctx.addIssue({ code: 'custom', message: `Duplicate symbol '${item.symbol}'`, path: [index, 'symbol'] });
    }
    seen.add(item.symbol);
  });
}

// strictObject: an unknown field (e.g. a typo like "prise") is an error instead of being silently dropped.
export const splitOrderBodySchema = z.strictObject({
  orderType: z.enum(OrderType),
  amount: z
    .number()
    .positive('Amount must be greater than 0')
    .max(MAX_ORDER_AMOUNT, `Amount must be at most ${MAX_ORDER_AMOUNT}`)
    .refine(hasAtMostDecimals(2), 'Amount must have at most 2 decimal places'),
  // abort: the whole-portfolio checks are pointless on an empty or oversized list.
  portfolio: z
    .array(portfolioItemSchema)
    .min(1, { error: 'Portfolio must contain at least one stock', abort: true })
    .max(MAX_PORTFOLIO_SIZE, { error: `Portfolio must contain at most ${MAX_PORTFOLIO_SIZE} stocks`, abort: true })
    .superRefine(checkPortfolio),
  // Only checked, not renamed: Intl would turn Asia/Kolkata into the old name Asia/Calcutta.
  timeZone: z
    .string()
    .trim()
    .refine((name) => TimeZone.isValid(name), 'Time zone must be an IANA name, e.g. America/New_York or Asia/Kolkata')
    .optional(),
});

/**
 * A query-string number: plain digits only, then converted and range-checked.
 * Stricter than Number(), which would also accept "0x2", "1e1" and " 2".
 */
const wholeNumberParam = (max: number) =>
  z.string().regex(/^\d+$/, 'Must be a whole number').transform(Number).pipe(z.number().min(1).max(max));

export const listOrdersQuerySchema = z.object({
  page: wholeNumberParam(Number.MAX_SAFE_INTEGER).default(1),
  limit: wholeNumberParam(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  orderType: z.enum(OrderType).optional(),
});

export type SplitOrderBody = z.infer<typeof splitOrderBodySchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
