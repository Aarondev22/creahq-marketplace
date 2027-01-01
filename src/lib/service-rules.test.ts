import { describe, expect, it } from "vitest";
import {
  canCompleteService,
  canDeliverService,
  canRequestServiceRevision,
  missingRequiredBriefAnswers,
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
});
