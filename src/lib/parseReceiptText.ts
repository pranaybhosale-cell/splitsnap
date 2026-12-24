export interface ParsedReceiptLine {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface ParsedReceiptResult {
  items: ParsedReceiptLine[];
  taxPercent?: number;
  discountAmount?: number;
  rawLinesChecked: number;
}

const IGNORE_KEYWORDS =
  /\b(subtotal|sub\s*-?\s*total|grand\s*total|net\s*total|net\s*sales|net\s*amount|total\s*amount|total\s*due|total\s*qty|tota[l1i]s?|amount\s*due|balance|payable|cash|card|credit|debit|visa|mastercard|amex|chip\s*card|aid\s*:|upi|paytm|gpay|phonepe|paid|change|invoice|receipt|bill\s*no|bill\s*date|chk\s*no|kot|table|tbl|waiter|server|cashier|date|time|phone|tel|mob|gstin|gst\s*no|fssai|cin|pan|sac|hsn|thank\s*you|thanks|visit\s*again|welcome|round\s*off|rounding|order\s*no|token|pax|covers|qty\s+item|item\s+name|particulars|description|s[o0][l1]d\s*items|tare\s*weight|bag\s*refund|returns?|all\s*returns|require\s*a\s*receipt|days\s*for|additional\s*info|whole\s*foods|market|blvd|avenue|ave|street|road|rd\.?|ste\.?|suite|highway|hwy|pkwy|biscayne)\b/i;

// US State + ZIP code (e.g. "FL 33181", "FL 33181 2712") or phone numbers
const ADDRESS_OR_PHONE_RE =
  /(?:,\s*[A-Z]{2}\s+\d{5}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b|\b\d{5}[-\s]\d{4}\b)/i;

const TAX_LINE_RE =
  /\b(gst|cgst|sgst|igst|vat|tax|service\s*charge|s\.?\s*chg)\b.*?(\d+(?:\.\d+)?)\s*%/i;

const TOTAL_SAVINGS_RE = /\b(total\s*savings|total\s*discount)\b/i;
const DISCOUNT_LINE_RE =
  /\b(discount|disc|coupon|promo|savings|less)\b[^\d-]*-?\s*\$?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/i;

const TOTAL_WORD_RE = /^\s*(tota[l1i]s?|amt|amount|net|sum|gl\s*\d+\s*tota[l1i]s?)\b/i;
const UNIT_ONLY_WORD_RE = /^(each|ea|lb|lbs|oz|kg|gm|g|ml|pcs?|pkg|ct)\b\.?$/i;

// Trailing tax flags common on US/UK grocery receipts (e.g. "$9.29 FT", "$3.20 F")
const TRAILING_TAX_FLAG_RE = /\s+(?:FT|TX|NF|TF|F|T|N|H|A|B)\s*$/i;

function normalizeOcrLine(raw: string): string {
  return raw
    .replace(/[|¦│]/g, " ")
    .replace(/[₹]/g, " ")
    .replace(/\b(Rs\.?|INR|USD|EUR)\b/gi, " ")
    .replace(/\/-\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fixes common OCR glitches in numeric price strings:
 * - "480 00" -> "480.00"
 * - "48O.00" -> "480.00"
 * - "1,250.50" -> "1250.50"
 * - "$9.29" -> "9.29"
 */
function parseFuzzyPrice(token: string): number | null {
  let cleaned = token
    .trim()
    .replace(/[oO](?=\d|\.|,|$)/g, "0")
    .replace(/(?<=\d|\.|,)[oO]/g, "0")
    .replace(/^[₹$€£?]+/, "")
    .replace(/\/-$/, "")
    .replace(/,/g, "");

  if (/^\d{1,5}\s\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\s/, ".");
  }

  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const val = parseFloat(cleaned);
  if (!Number.isFinite(val) || val <= 0 || val > 100000) return null;
  return val;
}

function stripTrailingTaxFlag(line: string): string {
  // Only strip single/two-letter tax flag if preceded by a price-like number
  if (/\d(?:[.,]\d{2})?\s+(?:FT|TX|NF|TF|F|T|N|H|A|B)\s*$/i.test(line)) {
    return line.replace(TRAILING_TAX_FLAG_RE, "").trim();
  }
  return line;
}

/**
 * Parses OCR output from both restaurant receipts (India/global) and
 * grocery receipts (e.g., Whole Foods / Walmart / Target):
 * - Trailing tax flags: "GTS GINGERADE KMBCHA   $9.29 FT"
 * - Multi-line weighted items:
 *     "BANANA"
 *     "4.64 lb @ $0.69 /lb   $3.20 F"
 * - Multi-line quantity items:
 *     "OG STRAWBERRIES"
 *     "2 @ $6.99 ea   $13.98 F"
 * - Multi-column POS tables: "Butter Chicken 2 350.00 700.00"
 * - Sale / BYO Bag negative discount lines: "*Sale* @ 2 for $8.89  -$0.54"
 * - Tax % summing (CGST + SGST or single Tax 7.00%)
 * - Rejects addresses, ZIP codes, card lines, totals, and Sold Items rows
 */
export function parseReceiptText(rawText: string): ParsedReceiptResult {
  const rawLines = rawText
    .split(/\r?\n/)
    .map(normalizeOcrLine)
    .filter((l) => l.length >= 2);

  const items: ParsedReceiptLine[] = [];
  let taxPercentSum = 0;
  let foundTax = false;
  let lineLevelDiscounts = 0;
  let explicitTotalSavings: number | undefined;
  let pendingName: string | null = null;
  let inFooterSection = false;

  for (const rawLine of rawLines) {
    const line = stripTrailingTaxFlag(rawLine);

    // Once we hit Subtotal / Total / Tax / Paid / Returns, stop reading items
    if (
      /\b(subtotal|sub\s*-?\s*total|net\s*sales|paid\s*:|chip\s*card|returns\s*:|all\s*returns|s[o0][l1]d\s*items)\b/i.test(
        line
      )
    ) {
      inFooterSection = true;
    }

    // 1) Tax percentage lines (safe even in footer)
    const taxMatch = line.match(TAX_LINE_RE);
    if (taxMatch) {
      const pct = parseFloat(taxMatch[2]);
      if (Number.isFinite(pct) && pct > 0 && pct <= 40) {
        taxPercentSum += pct;
        foundTax = true;
      }
      pendingName = null;
      continue;
    }

    // 2) Explicit "Total Savings: -$4.74" (avoid misreading "$" as "4" in "$4.74")
    if (TOTAL_SAVINGS_RE.test(line)) {
      const negMatch = line.match(/-\s*\$?\s*(\d{1,4}(?:\.\d{2})?)\s*$/);
      if (negMatch) {
        const val = parseFuzzyPrice(negMatch[1]);
        if (val !== null) explicitTotalSavings = val;
      }
      pendingName = null;
      continue;
    }

    // 3) Negative discount/sale/bag lines (e.g. "*Sale* @ 2 for $8.89 -$0.54", "BYO Bag FL -$0.20")
    const negItemMatch = line.match(/-\s*[$€£₹]?\s*(\d{1,4}(?:\.\d{1,2}))\s*$/);
    if (negItemMatch && !inFooterSection) {
      const val = parseFuzzyPrice(negItemMatch[1]);
      if (val !== null) {
        lineLevelDiscounts += val;
      }
      pendingName = null;
      continue;
    }

    // 4) Named discount lines ("Discount 100")
    const discMatch = line.match(DISCOUNT_LINE_RE);
    if (discMatch && !/\*/.test(line)) {
      const val = parseFuzzyPrice(discMatch[2]);
      if (val !== null) {
        if (TOTAL_SAVINGS_RE.test(line)) explicitTotalSavings = val;
        else lineLevelDiscounts += val;
      }
      pendingName = null;
      continue;
    }

    // Skip anything after footer starts, except tax/savings already handled above
    if (inFooterSection) {
      pendingName = null;
      continue;
    }

    // 5) Ignore addresses, phone numbers, headers, unit-only words
    if (
      ADDRESS_OR_PHONE_RE.test(line) ||
      IGNORE_KEYWORDS.test(line) ||
      TOTAL_WORD_RE.test(line) ||
      UNIT_ONLY_WORD_RE.test(line) ||
      /^\d+\s+each$/i.test(line) ||
      /^\*?\s*sale\s*\*?/i.test(line)
    ) {
      pendingName = null;
      continue;
    }

    // 6) Multi-line weighted / quantity detail line paired with pendingName:
    //    "4.64 lb @ $0.69 /lb $3.20"  OR  "2 @ $6.99 ea $13.98"
    if (pendingName && /@/.test(line)) {
      const detailPriceMatch = line.match(
        /[$€£₹?]?\s*([\doO]{1,5}(?:[.,][\doO]{1,2}))\s*$/
      );
      if (detailPriceMatch) {
        const lineTotal = parseFuzzyPrice(detailPriceMatch[1]);
        if (lineTotal !== null) {
          // If it's "2 @ $6.99 ea $13.98" (whole count, not lb/kg), extract qty
          const isWeight = /\b(lb|lbs|kg|oz|gm|g)\b/i.test(line);
          let qty = 1;
          if (!isWeight) {
            const qtyMatch = line.match(/^(\d{1,2})\s*@/);
            if (qtyMatch) {
              const q = parseInt(qtyMatch[1], 10);
              if (q >= 1 && q <= 30) qty = q;
            }
          }
          items.push({
            name: pendingName,
            quantity: qty,
            unitPrice: Math.round((lineTotal / qty) * 100) / 100,
          });
          pendingName = null;
          continue;
        }
      }
      pendingName = null;
      continue;
    }

    // 7) Standalone price line paired with previous item name
    const standalonePrice = parseFuzzyPrice(line);
    if (standalonePrice !== null && pendingName && /\./.test(line)) {
      items.push({
        name: pendingName,
        quantity: 1,
        unitPrice: Math.round(standalonePrice * 100) / 100,
      });
      pendingName = null;
      continue;
    }

    // 8) Multi-column POS row: "Item Name   Qty   Rate   Amount"
    const multiColMatch = line.match(
      /^(.+?)\s+(\d{1,2})\s+(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)\s+(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)$/
    );
    if (multiColMatch) {
      const namePart = cleanItemName(multiColMatch[1]);
      const qty = parseInt(multiColMatch[2], 10);
      const rate = parseFuzzyPrice(multiColMatch[3]);
      const amt = parseFuzzyPrice(multiColMatch[4]);
      if (namePart && qty >= 1 && qty <= 30 && rate !== null && amt !== null) {
        const expected = qty * rate;
        if (Math.abs(expected - amt) <= Math.max(2, amt * 0.12)) {
          items.push({
            name: namePart,
            quantity: qty,
            unitPrice: Math.round((amt / qty) * 100) / 100,
          });
          pendingName = null;
          continue;
        }
      }
    }

    // 9) Standard trailing price (handles "$9.29", "480.00", "480 00", "4O 00")
    const priceMatch = line.match(
      /^(.*?)\s+[$€£?]?\s*([\doO]{1,5}(?:,[\doO]{3})*(?:[.,][\doO]{1,2}|\s[\doO]{2})?)\s*$/
    );
    if (priceMatch) {
      let nameRaw = priceMatch[1].replace(/[-–—.:*]+$/, "").trim();
      const rawNum = priceMatch[2];
      const totalPrice = parseFuzzyPrice(rawNum);

      // Avoid treating 4-digit ZIP/year/store codes without decimals as prices
      // if the line has comma-separated city/state or is clearly metadata
      const hasDecimalOrCurrency =
        /[.,]\d{2}$/.test(rawNum) ||
        /\s\d{2}$/.test(rawNum) ||
        /[$€£]/.test(line);
      const looksLikeZipOrCode =
        !hasDecimalOrCurrency && totalPrice !== null && totalPrice >= 1000 && /,\s*[A-Z]{2}\b/.test(nameRaw);

      if (totalPrice !== null && !looksLikeZipOrCode) {
        let qty = 1;

        const qtyLead = nameRaw.match(/^(\d{1,2})\s*[xX×]?\s+(.+)$/);
        if (qtyLead) {
          const parsedQty = parseInt(qtyLead[1], 10);
          if (parsedQty >= 1 && parsedQty <= 30) {
            qty = parsedQty;
            nameRaw = qtyLead[2].trim();
          }
        } else {
          const qtyTrail = nameRaw.match(
            /^(.+?)\s+(?:[xX×]\s*(\d{1,2})|\((\d{1,2})\))$/
          );
          if (qtyTrail) {
            const parsedQty = parseInt(qtyTrail[2] || qtyTrail[3], 10);
            if (parsedQty >= 1 && parsedQty <= 30) {
              qty = parsedQty;
              nameRaw = qtyTrail[1].trim();
            }
          }
        }

        const cleaned = cleanItemName(nameRaw);
        if (cleaned) {
          items.push({
            name: cleaned,
            quantity: qty,
            unitPrice: Math.round((totalPrice / qty) * 100) / 100,
          });
          pendingName = null;
          continue;
        }
      }
    }

    // 10) No price on this line — remember it for multi-line grocery/restaurant items
    const possibleName = cleanItemName(line);
    if (possibleName && !/\d{4,}/.test(line) && !UNIT_ONLY_WORD_RE.test(possibleName)) {
      pendingName = possibleName;
    } else {
      pendingName = null;
    }
  }

  // Prefer line-level discounts when present, otherwise explicit Total Savings
  // and guard against OCR inflation (discount cannot exceed subtotal)
  const subtotal = items.reduce((acc, it) => acc + it.quantity * it.unitPrice, 0);
  let finalDiscount: number | undefined;
  if (explicitTotalSavings !== undefined && explicitTotalSavings <= subtotal) {
    finalDiscount = explicitTotalSavings;
  } else if (lineLevelDiscounts > 0 && lineLevelDiscounts <= subtotal) {
    finalDiscount = lineLevelDiscounts;
  }

  return {
    items,
    taxPercent: foundTax ? Math.round(taxPercentSum * 100) / 100 : undefined,
    discountAmount:
      finalDiscount !== undefined
        ? Math.round(finalDiscount * 100) / 100
        : undefined,
    rawLinesChecked: rawLines.length,
  };
}

function cleanItemName(raw: string): string | null {
  const name = raw
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9)]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const letters = (name.match(/[a-zA-Z]/g) ?? []).length;
  if (letters < 2 || name.length < 3 || name.length > 60) return null;
  if (UNIT_ONLY_WORD_RE.test(name)) return null;
  return name;
}
