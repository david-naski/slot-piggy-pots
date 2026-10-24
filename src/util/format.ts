/** Money formatting — one Intl.NumberFormat, currency set once from /init. */

let formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Plain 2-dp number formatter for bitmap-font labels (the win font has digits, '.' and ',' only). */
const plain = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function setCurrency(code: string): void {
  try {
    formatter = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch {
    // unknown currency code — keep the previous formatter
  }
}

/** Currency string for text labels (e.g. "$1,234.50"). */
export function fmt(amount: number): string {
  return formatter.format(amount);
}

/** Digits-only string for the bitmap win font (e.g. "1,234.50"). */
export function fmtPlain(amount: number): string {
  return plain.format(amount);
}
