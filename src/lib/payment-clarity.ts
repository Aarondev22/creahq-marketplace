export type PriceModel = "fixed" | "pwyw";
export type BillingInterval = "one_time" | "monthly";

/** Klare Preis-Kennzeichnung für Käufer: Festpreis/Wunschpreis, Auktion und Einmalzahlung. */
export function paymentClarity(
  priceModel: string | null | undefined,
  billingInterval: string | null | undefined,
  saleType?: string | null,
) {
  const auction = saleType === "auction";
  const monthly = !auction && billingInterval === "monthly";
  const pwyw = !auction && priceModel === "pwyw";
  if (auction) {
    return {
      monthly,
      pwyw,
      auction,
      pricePrefix: "ab ",
      priceSuffix: "",
      badge: "Auktion · Höchstgebot gewinnt",
      note: "Startpreis. Gebote sind bindend. Der Höchstbieter bezahlt nach Auktionsende.",
    };
  }
  return {
    monthly,
    pwyw,
    auction,
    pricePrefix: pwyw ? "ab " : "",
    priceSuffix: monthly ? " / Monat" : "",
    badge: monthly
      ? pwyw
        ? "Monatliches Abo · ab Mindestpreis"
        : "Monatliches Abo"
      : "Sofort-Download",
    note: monthly ? "Monatliches Abo · monatlich kündbar" : "",
  };
}
