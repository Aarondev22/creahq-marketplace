import { describe, expect, it } from "vitest";
import { contactRateLimitSubject, validateContactInput } from "./contact-rules";

describe("Kontaktformular", () => {
  const base = {
    name: "Ada",
    email: "ada@example.com",
    message: "Hallo, ich habe eine Frage zum Produkt.",
    website: "",
    startedAt: 1_000_000,
  };

  it("akzeptiert eine normale Nachricht nach Mindest-Ausfüllzeit", () => {
    expect(validateContactInput(base, 1_002_000)).toEqual({
      ok: true,
      value: {
        name: "Ada",
        email: "ada@example.com",
        message: "Hallo, ich habe eine Frage zum Produkt.",
      },
    });
  });

  it("blockiert Honeypot, zu schnelles Absenden und ungültige E-Mails", () => {
    expect(validateContactInput({ ...base, website: "http://spam.test" }, 1_002_000).ok).toBe(false);
    expect(validateContactInput(base, 1_000_500).ok).toBe(false);
    expect(validateContactInput({ ...base, email: "keine-mail" }, 1_002_000).ok).toBe(false);
    expect(validateContactInput({ ...base, message: "hi" }, 1_002_000).ok).toBe(false);
  });

  it("erzeugt für gleiche Kennung dieselbe UUID und für andere eine andere", () => {
    const first = contactRateLimitSubject("contact:ada@example.com:127.0.0.1");
    const second = contactRateLimitSubject("contact:ada@example.com:127.0.0.1");
    const other = contactRateLimitSubject("contact:ada@example.com:10.0.0.1");
    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
