export interface PricingSettings {
  transactionFee: number; // % of selling price
  processingFee: number; // % of selling price
  processingFeeFixedInr: number; // ₹ per order
  usdInrRate: number; // ₹ per $1
  regulatoryFee: number; // %
  sellerFeeGst: number; // % GST charged on seller fees (default 0)
  tds: number; // %
  tcs: number; // %
  payoneerFee: number; // % charged by Payoneer on the Etsy cash payout
  tdsTcsFinalCost: boolean; // treat TDS/TCS as final cost
  adsSpend: number; // average Etsy ads cost %
  offsiteAdsOn: boolean;
  offsiteAdsPct: number; // %
  otherExpense: number; // % of profit before income tax spent on other business expenses
  incomeTax: number; // %
  targetNetProfit: number; // %
  defaultDiscount: number; // % default discount used by the calculator
  minNetProfit: number; // $ minimum final net profit per order
  shipping: number; // $
  buyerTaxOn: boolean;
  buyerTaxPct: number; // %
}

export const DEFAULT_SETTINGS: PricingSettings = {
  transactionFee: 6.5,
  processingFee: 5,
  processingFeeFixedInr: 25,
  usdInrRate: 95,
  regulatoryFee: 0.05,
  sellerFeeGst: 0,
  tds: 0.1,
  tcs: 0.5,
  payoneerFee: 2.5,
  tdsTcsFinalCost: false,
  adsSpend: 15,
  offsiteAdsOn: false,
  offsiteAdsPct: 15,
  otherExpense: 0,
  incomeTax: 15,
  targetNetProfit: 10,
  defaultDiscount: 40,
  minNetProfit: 50,
  shipping: 60,
  buyerTaxOn: false,
  buyerTaxPct: 0,
};

export const ETSY_FEE_PCT = 15; // fixed Etsy fee, % of selling price

export const SHIPPING_OPTIONS = {
  single: { label: "Single", inr: 3000 },
  certified: { label: "Certified", inr: 6000 },
};
export type ShippingType = keyof typeof SHIPPING_OPTIONS;

export interface Breakdown {
  sellingPrice: number;
  etsyFee: number;
  adsSpend: number;
  shipping: number;
  productCost: number;
  netProfit: number;
  netProfitPct: number;
}

/** Per-row overrides. adsPct is an absolute percentage (0 = no ads). */
export interface CalcOptions {
  adsPct?: number;
}

function adsPercent(s: PricingSettings, o?: CalcOptions): number {
  return Math.max(0, o?.adsPct ?? s.adsSpend);
}

/**
 * Selling Price = (Product Cost + Shipping) / (1 - Etsy Fee % - Ads % - Target %)
 * Returns NaN when the percentages add up to 100% or more.
 * Amounts are unrounded USD, so the INR figures match an INR calculation.
 */
export function calculateSellingPrice(cost: number, s: PricingSettings, o?: CalcOptions): number {
  const remaining = 100 - ETSY_FEE_PCT - adsPercent(s, o) - Math.max(0, s.targetNetProfit);
  if (!(remaining > 1e-9)) return NaN;
  return ((cost + s.shipping) * 100) / remaining;
}

/** Net Profit = Selling Price - Product Cost - Shipping - Etsy Fee - Ads Cost */
export function computeBreakdown(cost: number, sellingPrice: number, s: PricingSettings, o?: CalcOptions): Breakdown {
  const S = sellingPrice;
  const etsyFee = (S * ETSY_FEE_PCT) / 100;
  const ads = (S * adsPercent(s, o)) / 100;
  const net = S - cost - s.shipping - etsyFee - ads;
  return {
    sellingPrice: S,
    etsyFee,
    adsSpend: ads,
    shipping: s.shipping,
    productCost: cost,
    netProfit: net,
    netProfitPct: S > 0 ? (net / S) * 100 : NaN,
  };
}

export type Currency = "USD" | "INR";

export interface ParsedProduct {
  name: string;
  cost: number; // USD, full precision
  amount: number; // as typed
  currency: Currency;
}

/**
 * Flexible cost parser. Any line containing a name and a number works:
 *   "Silver 25000" · "14KT LGD ₹55,686" · "ABC Ring $300" · "Platinum Moiss - 23811"
 * Currency comes from the symbol when present (₹ / Rs / INR vs $ / USD),
 * otherwise the currently selected default currency is used.
 */
export function parseProducts(
  text: string,
  opts?: { usdInrRate?: number; defaultCurrency?: Currency },
): ParsedProduct[] {
  const rate = opts?.usdInrRate && opts.usdInrRate > 0 ? opts.usdInrRate : 1;
  const def: Currency = opts?.defaultCurrency ?? "USD";
  const out: ParsedProduct[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    // last number in the line is the cost
    const numRe = /(-?[0-9][0-9,]*(?:\.[0-9]+)?)/g;
    let m: RegExpExecArray | null;
    let last: RegExpExecArray | null = null;
    while ((m = numRe.exec(line))) last = m;
    if (!last) continue;
    const amount = parseFloat(last[1].replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const before = line.slice(0, last.index);
    const after = line.slice(last.index + last[0].length);
    const around = `${before} ${after}`;
    let currency: Currency = def;
    if (/₹|\brs\.?\b|\binr\b/i.test(around)) currency = "INR";
    else if (/\$|\busd\b/i.test(around)) currency = "USD";

    const name =
      before
        .replace(/₹|\$/g, " ")
        .replace(/\b(rs\.?|inr|usd|cost|price)\b/gi, " ")
        .replace(/[\s:\-–—|,]+$/, "")
        .trim() || `Item ${out.length + 1}`;

    out.push({
      name,
      cost: currency === "INR" ? amount / rate : amount,
      amount,
      currency,
    });
  }
  return out;
}

export function roundPrice(n: number): number {
  return Math.ceil(n * 100) / 100;
}

/** Original Price = Selling Price / (1 - Discount %). NaN at 100% or more. */
export function compareAtPrice(sellingPrice: number, discountPct: number): number {
  if (!(discountPct > 0)) return sellingPrice;
  if (discountPct >= 100) return NaN;
  return sellingPrice / (1 - discountPct / 100);
}

/* ---------- Jewelry quotation parsing ---------- */

export interface QuotedItem {
  metal: string;
  stone: "LGD" | "Moissanite";
  name: string;
  inr: number;
  cost: number; // USD
}

// (?![a-zA-Z]) instead of \b — pasted tables glue metal names to gram
// numbers (e.g. "18KT3.51", "Silver2.4") where no word boundary exists.
const METALS: { key: string; label: string; re: RegExp }[] = [
  { key: "10KT", label: "10KT", re: /(^|[^0-9])10\s*(?:kt|k|karat|carat)(?![a-zA-Z])/i },
  { key: "14KT", label: "14KT", re: /(^|[^0-9])14\s*(?:kt|k|karat|carat)(?![a-zA-Z])/i },
  { key: "18KT", label: "18KT", re: /(^|[^0-9])18\s*(?:kt|k|karat|carat)(?![a-zA-Z])/i },
  { key: "SILVER", label: "Silver", re: /(^|[^a-zA-Z])silver(?![a-zA-Z])/i },
  { key: "PLATINUM", label: "Platinum", re: /(^|[^a-zA-Z])(?:platinum|plat|950\s*pt|pt\s*950)(?![a-zA-Z])/i },
];

/** All numeric tokens in a row, in column order. */
function rowNumbers(line: string): { value: number; rupee: boolean }[] {
  // strip purity tokens like "10KT" / "18 K" so they aren't read as amounts
  const cleaned = line.replace(/(^|[^0-9])(\d{2})\s*(?:kt|k|karat|carat)(?![a-zA-Z])/gi, "$1 ");
  const out: { value: number; rupee: boolean }[] = [];
  const re = /(₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) {
    const v = parseFloat(m[2].replace(/,/g, ""));
    if (Number.isFinite(v)) out.push({ value: v, rupee: Boolean(m[1]) });
  }
  return out;
}

/**
 * Pick the final LGD / Moissanite totals from a quotation row.
 * Summary format: Purity | Grams | Metal Total | LGD Amount | Moiss. Amount |
 * Total (LGD) | Total (Moiss.)  -> the last two columns are the final costs.
 * Legacy format: Purity | Grams | Metal | LGD | Natural | Moiss.
 */
function pickTotals(tokens: { value: number; rupee: boolean }[]): { lgd: number; moiss: number } | null {
  const nums = tokens.map((t) => t.value);
  const rupeeCount = tokens.filter((t) => t.rupee).length;
  const n = nums.length;
  if (n < 2) return null;
  // Summary table: last two columns are Total (LGD) / Total (Moiss.)
  if (n >= 6) return { lgd: nums[n - 2], moiss: nums[n - 1] };
  // Legacy table: Grams | Metal | LGD | Natural | Moiss.
  if (n === 5 && rupeeCount < 5) return { lgd: nums[2], moiss: nums[4] };
  if (n === 5) return { lgd: nums[n - 2], moiss: nums[n - 1] };
  if (n === 3) return { lgd: nums[0], moiss: nums[2] };
  return { lgd: nums[n - 2], moiss: nums[n - 1] };
}

/**
 * Extract the 10 supported metal × stone combinations from a pasted quotation
 * summary. Values are always read as INR (quotation tables are ₹) and converted
 * with the saved USD/INR rate. 24KT, 22KT and the Natural Diamond column are
 * ignored, and Total (LGD) / Total (Moiss.) are used as-is (already metal +
 * diamond combined) so nothing is double counted.
 */
export function parseJewelryQuotation(text: string, usdInrRate: number): QuotedItem[] {
  const rate = usdInrRate > 0 ? usdInrRate : 1;
  const found = new Map<string, QuotedItem>();

  const add = (metal: { key: string; label: string }, lgd: number, moiss: number) => {
    for (const [stone, inr] of [
      ["LGD", lgd],
      ["Moissanite", moiss],
    ] as ["LGD" | "Moissanite", number][]) {
      const key = `${metal.key}-${stone}`;
      if (found.has(key) || !(inr > 0)) continue;
      found.set(key, {
        metal: metal.label,
        stone,
        name: `${metal.label} ${stone}`,
        inr,
        cost: inr / rate,
      });
    }
  };

  const consume = (segment: string) => {
    if (/(^|[^0-9])(?:24|22)\s*(?:kt|k|karat|carat)(?![a-zA-Z])/i.test(segment)) return;
    const metalHit = METALS.find((m) => m.re.test(segment));
    if (!metalHit) return;
    if (found.has(`${metalHit.key}-LGD`) && found.has(`${metalHit.key}-Moissanite`)) return;
    const totals = pickTotals(rowNumbers(segment));
    if (!totals) return;
    add(metalHit, totals.lgd, totals.moiss);
  };

  const metalRe =
    /(?:10|14|18|22|24)\s*(?:kt|k|karat|carat)(?![a-zA-Z])|silver(?![a-zA-Z])|(?:platinum|plat|950\s*pt|pt\s*950)(?![a-zA-Z])/gi;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // Several rows flattened onto one line — split at each metal name
    metalRe.lastIndex = 0;
    const starts: number[] = [];
    let m: RegExpExecArray | null;
    while ((m = metalRe.exec(line))) starts.push(m.index);
    if (starts.length > 1) {
      for (let i = 0; i < starts.length; i++) {
        consume(line.slice(starts[i], starts[i + 1] ?? line.length));
      }
    } else {
      consume(line);
    }
  }

  const order: string[] = [];
  for (const m of METALS) for (const s of ["LGD", "Moissanite"]) order.push(`${m.key}-${s}`);
  return order.filter((k) => found.has(k)).map((k) => found.get(k)!);
}
