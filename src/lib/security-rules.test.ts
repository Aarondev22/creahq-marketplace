import { describe, expect, it } from "vitest";
import { canManageRole, canUseReservedSystemNames, isHiddenShopCssDeclaration, isReservedSystemName, trustedCheckoutOrigin, validateOfferAction, validateRoleChange } from "./security-rules";
import { hasDownloadConsent } from "./checkout-rules";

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
  it("blockiert bei toggleUserRole jede Founder-Vergabe durch Admins", () => {
    expect(() =>
      validateRoleChange({
        callerRoles: ["admin"],
        actorId: "admin_1",
        targetUserId: "admin_1",
        role: "founder",
        action: "add",
      }),
    ).toThrow(/nicht verwalten/i);
    expect(() =>
      validateRoleChange({
        callerRoles: ["admin"],
        actorId: "admin_1",
        targetUserId: "other_user",
        role: "founder",
        action: "add",
      }),
    ).toThrow(/nicht verwalten/i);
    expect(() =>
      validateRoleChange({
        callerRoles: ["admin"],
        actorId: "admin_1",
        targetUserId: "admin_1",
        role: "admin",
        action: "add",
      }),
    ).toThrow(/nicht verwalten/i);
  });
  it("erlaubt Admins nur einfache Rollen und Foundern die Founder-Rolle", () => {
    expect(
      validateRoleChange({
        callerRoles: ["admin"],
        actorId: "admin_1",
        targetUserId: "user_1",
        role: "seller",
        action: "add",
      }),
    ).toEqual({ role: "seller", action: "add" });
    expect(
      validateRoleChange({
        callerRoles: ["founder"],
        actorId: "founder_1",
        targetUserId: "user_1",
        role: "founder",
        action: "add",
      }),
    ).toEqual({ role: "founder", action: "add" });
    expect(() =>
      validateRoleChange({
        callerRoles: ["admin"],
        actorId: "admin_1",
        targetUserId: "other_user",
        role: "superadmin",
        action: "add",
      }),
    ).toThrow(/Ungültige Rolle/i);
  });
  it("verhindert fremde Zahlungs-Rücksprungadressen", () => {
    expect(() => trustedCheckoutOrigin("https://attacker.example/checkout")).toThrow();
    expect(trustedCheckoutOrigin("https://creahq.lovable.app/warenkorb")).toBe("https://creahq.lovable.app");
  });
  it("blockiert reservierte Systemnamen unabhängig von Schreibweise, Trennzeichen und Unicode", () => {
    expect(isReservedSystemName("  ADMIN ")).toBe(true);
    expect(isReservedSystemName("CreaHQ")).toBe(true);
    expect(isReservedSystemName("crea hq")).toBe(true);
    expect(isReservedSystemName("creahq_official")).toBe(true);
    expect(isReservedSystemName("CreaHQ Support")).toBe(true);
    expect(isReservedSystemName("CreaHQ Admin")).toBe(true);
    expect(isReservedSystemName("artist_admin")).toBe(true);
    expect(isReservedSystemName("teammember")).toBe(true);
    expect(isReservedSystemName("оfficial")).toBe(true);
    expect(isReservedSystemName("team")).toBe(true);
    expect(isReservedSystemName("stripe")).toBe(true);
    expect(isReservedSystemName("lovable")).toBe(true);
  });
  it("erlaubt normale Namen weiterhin", () => {
    expect(isReservedSystemName("Mara Designs")).toBe(false);
    expect(isReservedSystemName("studio-licht")).toBe(false);
  });
  it("erlaubt reservierte Namen ausschließlich Foundern", () => {
    expect(canUseReservedSystemNames(["founder"])).toBe(true);
    expect(canUseReservedSystemNames(["admin"])).toBe(false);
    expect(canUseReservedSystemNames(["seller"])).toBe(false);
  });
  it("erkennt CSS, das Shop-Impressum, Kopf oder Kauf-Buttons unsichtbar macht", () => {
    expect(isHiddenShopCssDeclaration("display: none")).toBe(true);
    expect(isHiddenShopCssDeclaration("visibility: hidden")).toBe(true);
    expect(isHiddenShopCssDeclaration("opacity: 0")).toBe(true);
    expect(isHiddenShopCssDeclaration("opacity: 0 !important")).toBe(true);
    expect(isHiddenShopCssDeclaration("position: fixed")).toBe(true);
    expect(isHiddenShopCssDeclaration("z-index: 9999")).toBe(true);
    expect(isHiddenShopCssDeclaration("clip-path: inset(50%)")).toBe(true);
    expect(isHiddenShopCssDeclaration("clip-path: circle(0)")).toBe(true);
    expect(isHiddenShopCssDeclaration("transform: scale(0)")).toBe(true);
    expect(isHiddenShopCssDeclaration("transform: scale(0.5)")).toBe(false);
    expect(isHiddenShopCssDeclaration("opacity: 0.5")).toBe(false);
    expect(isHiddenShopCssDeclaration("color: red")).toBe(false);
  });
  it("verlangt die aktive Widerrufs-Zustimmung für digitale Käufe", () => {
    expect(hasDownloadConsent(true)).toBe(true);
    expect(hasDownloadConsent(false)).toBe(false);
    expect(hasDownloadConsent(undefined)).toBe(false);
    expect(hasDownloadConsent("true")).toBe(false);
  });
});
