import { describe, expect, it } from "vitest";
import { canManageRole, canUseReservedSystemNames, isReservedSystemName, trustedCheckoutOrigin, validateOfferAction } from "./security-rules";

describe("Sicherheitsgrenzen", () => {
  it("verwirft unbekannte Angebotsaktionen statt fremde Angebote zurückzuziehen", () => {
    expect(() => validateOfferAction("delete")).toThrow();
    expect(validateOfferAction("withdraw")).toBe("withdraw");
  });
  it("verhindert Admin-Eskalation zu Gründer oder weiterem Admin", () => {
    expect(canManageRole(["admin"], "founder")).toBe(false);
    expect(canManageRole(["admin"], "admin")).toBe(false);
    expect(canManageRole(["founder"], "admin")).toBe(true);
  });
  it("verhindert fremde Zahlungs-Rücksprungadressen", () => {
    expect(() => trustedCheckoutOrigin("https://attacker.example/checkout")).toThrow();
    expect(trustedCheckoutOrigin("https://creahq.lovable.app/warenkorb")).toBe("https://creahq.lovable.app");
  });
  it("blockiert reservierte Systemnamen unabhängig von Großschreibung und Leerraum", () => {
    expect(isReservedSystemName("  ADMIN ")).toBe(true);
    expect(isReservedSystemName("CreaHQ")).toBe(true);
    expect(isReservedSystemName("team")).toBe(true);
    expect(isReservedSystemName("artist_admin")).toBe(false);
  });
  it("erlaubt reservierte Namen ausschließlich Foundern und Admins", () => {
    expect(canUseReservedSystemNames(["founder"])).toBe(true);
    expect(canUseReservedSystemNames(["admin"])).toBe(true);
    expect(canUseReservedSystemNames(["seller"])).toBe(false);
  });
});