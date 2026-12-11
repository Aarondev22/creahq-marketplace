import { describe, expect, it } from "vitest";
import { translateMessage } from "./i18n";

describe("translateMessage", () => {
  it("uses the selected language catalog", () => {
    expect(translateMessage("en", "Einstellungen")).toBe("Settings");
    expect(translateMessage("ja", "Dashboard")).toBe("ダッシュボード");
  });

  it("keeps unknown and German messages unchanged", () => {
    expect(translateMessage("de", "Unbekannter Text")).toBe("Unbekannter Text");
    expect(translateMessage("hi", "Unbekannter Text")).toBe("Unbekannter Text");
  });
});
