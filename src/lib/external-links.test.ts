import { describe, expect, it } from "vitest";
import {
  detectExternalDownloadProvider,
  externalDownloadNotice,
  isValidExternalDownloadUrl,
  validateExternalDownloadInput,
} from "./external-links";

describe("Externe Download-Links", () => {
  it("akzeptiert nur https und erlaubte Hosts", () => {
    expect(isValidExternalDownloadUrl("https://drive.google.com/file/d/abc123/view")).toBe(true);
    expect(isValidExternalDownloadUrl("https://github.com/user/repo/releases/download/v1/file.zip")).toBe(true);
    expect(isValidExternalDownloadUrl("https://raw.githubusercontent.com/user/repo/main/file.zip")).toBe(true);
    expect(isValidExternalDownloadUrl("https://objects.githubusercontent.com/asset")).toBe(true);
    expect(isValidExternalDownloadUrl("https://release-assets.githubusercontent.com/asset")).toBe(true);
    expect(isValidExternalDownloadUrl("http://drive.google.com/file/d/abc")).toBe(false);
    expect(isValidExternalDownloadUrl("https://example.com/file.zip")).toBe(false);
    expect(isValidExternalDownloadUrl("https://drive.google.com.evil.com/file")).toBe(false);
    expect(isValidExternalDownloadUrl("https://bit.ly/abc")).toBe(false);
    expect(isValidExternalDownloadUrl("https://user:pass@drive.google.com/file/d/x")).toBe(false);
  });

  it("erkennt den Anbieter", () => {
    expect(detectExternalDownloadProvider("https://drive.google.com/file/d/abc")).toBe("google_drive");
    expect(detectExternalDownloadProvider("https://github.com/u/r")).toBe("github");
    expect(detectExternalDownloadProvider("https://example.com")).toBeNull();
  });

  it("verlangt beide Pflicht-Checkboxen", () => {
    const url = "https://drive.google.com/file/d/abc/view";
    expect(validateExternalDownloadInput({ url, confirmedPublic: true, confirmedAvailable12Months: true })).toBeNull();
    expect(validateExternalDownloadInput({ url, confirmedPublic: false, confirmedAvailable12Months: true })).toContain("freigegeben");
    expect(validateExternalDownloadInput({ url, confirmedPublic: true, confirmedAvailable12Months: false })).toContain("12 Monate");
    expect(validateExternalDownloadInput({ url: "https://bit.ly/x", confirmedPublic: true, confirmedAvailable12Months: true })).toContain("Ungültiger Link");
  });

  it("kennzeichnet den Hinweis auf der Produktseite", () => {
    expect(externalDownloadNotice("https://github.com/u/r")).toBe(
      "Externer Download (GitHub) – nicht direkt bei CreaHQ gespeichert",
    );
    expect(externalDownloadNotice("https://drive.google.com/file/d/x")).toContain("Google Drive");
  });
});
