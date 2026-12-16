import { describe, expect, it } from "vitest";
import { formatLicenseKey, generateLicenseKey, isLicenseKeyFormat } from "./license-keys";
import {
  commercialSurchargeCents,
  licenseTypeLabel,
  normalizeLicenseType,
  priceForLicense,
  validateCommercialLicenseInput,
} from "./license-pricing";

describe("Lizenzschlüssel", () => {
  it("formatiert Bytes als CREA-XXXX-XXXX-XXXX", () => {
    expect(formatLicenseKey([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toBe("CREA-ABCD-EFGH-JKLM");
  });

  it("erzeugt gültige, unterschiedliche Schlüssel", () => {
    const first = generateLicenseKey();
    const second = generateLicenseKey();
    expect(isLicenseKeyFormat(first)).toBe(true);
    expect(isLicenseKeyFormat(second)).toBe(true);
    expect(first).not.toBe(second);
  });

  it("enthält keine leicht verwechselbaren Zeichen", () => {
    for (let i = 0; i < 20; i++) {
      expect(generateLicenseKey()).not.toMatch(/[IO01]/);
    }
  });
});

describe("Lizenzpreise", () => {
  it("normalisiert unbekannte Lizenztypen auf Standard", () => {
    expect(normalizeLicenseType("commercial")).toBe("commercial");
    expect(normalizeLicenseType("standard")).toBe("standard");
    expect(normalizeLicenseType("irgendwas")).toBe("standard");
    expect(licenseTypeLabel("commercial")).toContain("Gewerbliche");
  });

  it("addiert den Aufpreis nur bei gewerblicher Lizenz", () => {
    const base = { basePriceCents: 900, hasCommercialLicense: true, commercialPriceCents: 1500 };
    expect(priceForLicense({ ...base, licenseType: "standard" })).toBe(900);
    expect(priceForLicense({ ...base, licenseType: "commercial" })).toBe(2400);
    expect(priceForLicense({ ...base, licenseType: "commercial", hasCommercialLicense: false })).toBeNull();
    expect(commercialSurchargeCents(false, 1500)).toBe(0);
  });

  it("prüft den Aufpreis für gewerbliche Lizenzen", () => {
    expect(validateCommercialLicenseInput(false, 0)).toBeNull();
    expect(validateCommercialLicenseInput(true, 99)).toContain("1,00 €");
    expect(validateCommercialLicenseInput(true, 1500)).toBeNull();
  });
});
