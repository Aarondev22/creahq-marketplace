import { describe, expect, it } from "vitest";
import {
  canCompleteService,
  canDeliverService,
  canRequestServiceRevision,
  canSubmitServiceBrief,
  missingRequiredBriefAnswers,
  serviceEscrowReleaseAt,
  shouldAutoCompleteServiceOrder,
  shouldReleaseServiceEscrow,
  resolveServicePackageForCheckout,
  serviceOrderProgress,
  serviceOrderViewerRole,
  SERVICE_ORDER_STATUS_LABEL,
  serviceOrderDueAt,
  validateServicePackages,
  validateServiceRequirements,
  type ServicePackageInput,
} from "./service-rules";

const basic: ServicePackageInput = {
  tier: "basic",
  name: "Basic",
  description: "Ein Logoentwurf",
  priceCents: 4900,
  deliveryDays: 5,
  revisions: 1,
};

describe("Service-Regeln", () => {
  it("verlangt ein gültiges Basic-Paket mit Mindestpreis und Lieferzeit", () => {
    expect(validateServicePackages([basic])).toBeNull();
    expect(validateServicePackages([])).toMatch(/ein bis drei/);
    expect(validateServicePackages([{ ...basic, priceCents: 99 }])).toMatch(/1,00/);
    expect(validateServicePackages([{ ...basic, deliveryDays: 0 }])).toMatch(/Lieferzeit/);
    expect(validateServicePackages([basic, basic])).toMatch(/eindeutige Stufe/);
  });

  it("verlangt mindestens eine verpflichtende Briefing-Frage", () => {
    expect(validateServiceRequirements([{ question: "Welchen Stil wünschst du dir?", required: true }])).toBeNull();
    expect(validateServiceRequirements([{ question: "Optional?", required: false }])).toMatch(/verpflichtend/);
    expect(validateServiceRequirements([])).toMatch(/ein bis acht/);
  });

  it("findet fehlende Pflichtantworten anhand der gespeicherten Fragen-IDs", () => {
    const requirements = [
      { id: "q1", question: "Ziel?", required: true },
      { id: "q2", question: "Notiz?", required: false },
    ];
    expect(missingRequiredBriefAnswers(requirements, { q1: "Launch" })).toHaveLength(0);
    expect(missingRequiredBriefAnswers(requirements, { q1: " " }).map((item) => item.id)).toEqual(["q1"]);
  });

  it("startet die Lieferfrist erst mit dem Briefing", () => {
    expect(serviceOrderDueAt(new Date("2027-01-01T12:00:00Z"), 5).toISOString()).toBe("2027-01-06T12:00:00.000Z");
  });

  it("erlaubt Lieferung nur während der Arbeit oder Überarbeitung", () => {
    expect(canDeliverService("in_progress")).toBe(true);
    expect(canDeliverService("revision_requested")).toBe(true);
    expect(canDeliverService("awaiting_brief")).toBe(false);
    expect(canDeliverService("completed")).toBe(false);
  });

  it("begrenzt Überarbeitungen auf die gebuchte Anzahl", () => {
    expect(canRequestServiceRevision({ status: "delivered", revisionsUsed: 0, revisionsTotal: 1 })).toBe(true);
    expect(canRequestServiceRevision({ status: "delivered", revisionsUsed: 1, revisionsTotal: 1 })).toBe(false);
    expect(canRequestServiceRevision({ status: "in_progress", revisionsUsed: 0, revisionsTotal: 2 })).toBe(false);
  });

  it("lässt die Abnahme nur nach einer Lieferung zu", () => {
    expect(canCompleteService("delivered")).toBe(true);
    expect(canCompleteService("in_progress")).toBe(false);
  });

  it("wählt beim Paket-Checkout nur ein aktives Paket des richtigen Angebots", () => {
    const packages = [
      { id: "pkg-basic", listing_id: "listing-1", is_active: true, price_cents: 4900 },
      { id: "pkg-old", listing_id: "listing-1", is_active: false, price_cents: 3900 },
      { id: "pkg-other", listing_id: "listing-2", is_active: true, price_cents: 9900 },
    ];
    expect(resolveServicePackageForCheckout(packages, "listing-1", "pkg-basic")?.price_cents).toBe(4900);
    expect(resolveServicePackageForCheckout(packages, "listing-1", "pkg-old")).toBeNull();
    expect(resolveServicePackageForCheckout(packages, "listing-1", "pkg-other")).toBeNull();
    expect(resolveServicePackageForCheckout(packages, "listing-1", null)).toBeNull();
  });

  it("erlaubt Briefing, Lieferung und Abnahme nur in den passenden Rollen und Status", () => {
    expect(canSubmitServiceBrief({ userId: "buyer", buyerId: "buyer", status: "awaiting_brief" })).toBe(true);
    expect(canSubmitServiceBrief({ userId: "seller", buyerId: "buyer", status: "awaiting_brief" })).toBe(false);
    expect(canSubmitServiceBrief({ userId: "buyer", buyerId: "buyer", status: "delivered" })).toBe(false);
    expect(serviceOrderViewerRole("buyer", { buyer_id: "buyer", seller_id: "seller" })).toBe("buyer");
    expect(serviceOrderViewerRole("seller", { buyer_id: "buyer", seller_id: "seller" })).toBe("seller");
    expect(serviceOrderViewerRole("stranger", { buyer_id: "buyer", seller_id: "seller" })).toBeNull();
  });

  it("nimmt nach 10 Tagen ohne offene Meldung automatisch ab und gibt die Auszahlung frei", () => {
    const now = Date.parse("2026-06-11T00:00:00.000Z");
    const deliveredAt = "2026-06-01T00:00:00.000Z";
    expect(serviceEscrowReleaseAt({ deliveredAt })).toBe(Date.parse("2026-06-11T00:00:00.000Z"));
    expect(shouldAutoCompleteServiceOrder({ status: "delivered", deliveredAt, hasOpenDispute: false, now })).toBe(true);
    expect(shouldAutoCompleteServiceOrder({ status: "delivered", deliveredAt, hasOpenDispute: true, now })).toBe(false);
    expect(shouldAutoCompleteServiceOrder({ status: "delivered", deliveredAt, hasOpenDispute: false, now: now - 1 })).toBe(false);
    expect(shouldAutoCompleteServiceOrder({ status: "completed", deliveredAt, hasOpenDispute: false, now })).toBe(false);

    const completedAt = "2026-06-01T00:00:00.000Z";
    expect(shouldReleaseServiceEscrow({ status: "completed", completedAt, hasOpenDispute: false, now })).toBe(true);
    expect(shouldReleaseServiceEscrow({ status: "completed", completedAt, hasOpenDispute: true, now })).toBe(false);
    expect(shouldReleaseServiceEscrow({ status: "completed", completedAt, escrowReleasedAt: completedAt, hasOpenDispute: false, now })).toBe(false);
  });

  it("bildet Fortschritt und Labels für jeden Auftragsstatus ab", () => {
    expect(serviceOrderProgress("awaiting_brief")).toBe(1);
    expect(serviceOrderProgress("in_progress")).toBe(2);
    expect(serviceOrderProgress("revision_requested")).toBe(3);
    expect(serviceOrderProgress("delivered")).toBe(4);
    expect(serviceOrderProgress("completed")).toBe(5);
    expect(serviceOrderProgress("cancelled")).toBe(0);
    expect(serviceOrderProgress("disputed")).toBe(0);
    expect(SERVICE_ORDER_STATUS_LABEL.completed).toBe("Abgeschlossen");
  });
});
