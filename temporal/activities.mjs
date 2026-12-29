// Aktivitäten: echte, exportierte Funktionen aus dem Projekt.
// Die .ts-Quellen werden über tsx geladen; die App bleibt unverändert.
// Alle Eingaben/Ausgaben sind reine Beträge und Flags (keine Secrets).
import { applyDiscountToLines, calculateCheckoutTotals } from "../src/lib/checkout-pricing.ts";
import { calculateTipSplit, feeForSale } from "../src/lib/fees.ts";
import { splitGrossForTax } from "../src/lib/tax-rules.ts";

export const activities = {
  // 1. Rabatt auf die Checkout-Zeilen verteilen
  applyDiscountToLines: (lines, discount) => applyDiscountToLines(lines, discount),
  // 2. Summen inkl. Käuferschutz berechnen
  calculateCheckoutTotals: (lines, shippingCents) => calculateCheckoutTotals(lines, shippingCents),
  // 3. Trinkgeld mit gestaffelter Verkaufsgebühr aufteilen
  calculateTipSplit: (tipCents, options) => calculateTipSplit(tipCents, options),
  // 4. Verkaufsgebühr und Auszahlung eines Artikels berechnen
  feeForSale: (input) => feeForSale(input),
  // 5. Enthaltene MwSt. aus dem Bruttobetrag herausrechnen
  splitGrossForTax: (grossCents, mode) => splitGrossForTax(grossCents, mode),
};
