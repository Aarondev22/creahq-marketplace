import { describe, expect, it } from "vitest";
import { SHOP_CODE_MIN_LENGTH, validateShopCode } from "./shop-code-rules";

describe("Shop-Code-Validierung", () => {
  it("akzeptiert leeren Code (automatisch generiert)", () => {
    expect(validateShopCode("")).toEqual({ ok: true });
  });
  it("lehnt zu kurze Codes ab", () => {
    expect(validateShopCode("ABC")).toMatchObject({ ok: false });
    expect(validateShopCode("AB12")).toMatchObject({ ok: false });
  });
  it("akzeptiert ausreichend lange Codes", () => {
    expect(validateShopCode("ABCD12")).toEqual({ ok: true });
  });
  it("lehnt zu einfache Codes ab", () => {
    expect(validateShopCode("AAAAAA")).toMatchObject({ ok: false });
    expect(validateShopCode("111111")).toMatchObject({ ok: false });
  });
  it("lehnt ungültige Zeichen ab", () => {
    expect(validateShopCode("ABC 123")).toMatchObject({ ok: false });
  });
});