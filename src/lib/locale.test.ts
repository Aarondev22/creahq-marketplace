import { describe, expect, it } from "vitest";
import { resolveLanguage } from "./locale";

describe("resolveLanguage", () => {
  it("maps regional browser preferences to the supported language", () => {
    expect(resolveLanguage("en-GB")).toBe("en");
    expect(resolveLanguage("fr_CA")).toBe("fr");
    expect(resolveLanguage("hi-IN")).toBe("hi");
  });

  it("uses simplified Chinese for Chinese browser preferences", () => {
    expect(resolveLanguage("zh")).toBe("zh-CN");
    expect(resolveLanguage("zh-TW")).toBe("zh-CN");
  });

  it("does not select unsupported languages", () => {
    expect(resolveLanguage("pt-BR")).toBeNull();
  });
});
