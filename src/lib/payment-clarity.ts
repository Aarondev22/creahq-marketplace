export type PriceModel = "fixed" | "pwyw";
export type BillingInterval = "one_time" | "monthly";

/** Klare Preis-Kennzeichnung für Käufer: Festpreis/Wunschpreis und Einmalzahlung/Abo. */
export function paymentClarity(
  priceModel: string | null | undefined,
  billingInterval: string | null | undefined,
) {
  const monthly = billingInterval === "monthly";
  const pwyw = priceModel === "pwyw";
  return {
    monthly,
    pwyw,
    priceSuffix: monthly ? " / Monat" : "",
    badge: monthly
      ? pwyw
        ? "Monatliches Abo · ab Mindestpreis"
        : "Monatliches Abo"
      : pwyw
        ? "Wunschpreis · Einmalzahlung"
        : "Festpreis · Einmalzahlung",
    note: monthly
      ? "Monatliche Abrechnung · jederzeit im Dashboard kündbar"
      : "Einmalzahlung · kein Abo",
  };
}
