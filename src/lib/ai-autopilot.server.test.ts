import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => {
  const state: Record<string, Row[]> = {};
  const removedPaths: string[][] = [];
  let aiAction = "block_listing";
  let nextId = 1;

  function filters() {
    return [] as ((row: Row) => boolean)[];
  }

  function build(table: string) {
    let op: "select" | "update" | "insert" | "delete" = "select";
    let payload: Row | Row[] | null = null;
    const activeFilters = filters();
    let limitCount: number | null = null;

    const execute = () => {
      const rows = state[table] ?? [];
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload ?? {}];
        const inserted = items.map((item) => ({ id: `gen_${nextId++}`, ...item }));
        state[table] = [...rows, ...inserted];
        return { data: inserted, error: null };
      }
      let matched = rows.filter((row) => activeFilters.every((filter) => filter(row)));
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      if (op === "update") {
        for (const row of matched) Object.assign(row, payload ?? {});
        return { data: null, error: null };
      }
      if (op === "delete") {
        state[table] = rows.filter((row) => !matched.includes(row));
        return { data: null, error: null };
      }
      return { data: matched.map((row) => ({ ...row })), error: null };
    };

    const builder: any = {
      select() {
        return builder;
      },
      update(next: Row) {
        op = "update";
        payload = next;
        return builder;
      },
      insert(next: Row | Row[]) {
        op = "insert";
        payload = next;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        activeFilters.push((row) => row[column] === value);
        return builder;
      },
      neq(column: string, value: unknown) {
        activeFilters.push((row) => row[column] !== value);
        return builder;
      },
      in(column: string, values: readonly unknown[]) {
        activeFilters.push((row) => values.includes(row[column]));
        return builder;
      },
      order() {
        return builder;
      },
      limit(count: number) {
        limitCount = count;
        return builder;
      },
      maybeSingle() {
        const result = execute();
        return Promise.resolve({ data: result.data?.[0] ?? null, error: null });
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve().then(() => execute()).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    state,
    removedPaths,
    build,
    setAiAction(action: string) {
      aiAction = action;
    },
    aiResponse() {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ action: aiAction, note: "Testbegründung" }) } }],
        }),
      };
    },
    reset() {
      for (const key of Object.keys(state)) delete state[key];
      removedPaths.length = 0;
      nextId = 1;
      aiAction = "block_listing";
    },
  };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => mocks.build(table),
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          mocks.removedPaths.push(paths);
          return { error: null };
        },
      }),
    },
  },
}));

import { triageReport } from "@/lib/ai-autopilot.server";
import { SHOP_WARNING_HOURS, shopWarningDeadline } from "@/lib/report-moderation-rules";

function seed() {
  mocks.state["platform_settings"] = [
    { id: 1, moderation_mode: "ai_autopilot", ai_api_key: "sk-test-key" },
  ];
  mocks.state["reports"] = [
    {
      id: "report_1",
      reporter_id: "user_reporter",
      target_type: "listing",
      target_id: "listing_foreign",
      reason: "copyright",
      note: "Angeblich kopiert",
      evidence_url: null,
      status: "open",
      admin_note: null,
      ai_handled: false,
      resolved_at: null,
    },
  ];
  mocks.state["listings"] = [
    {
      id: "listing_foreign",
      seller_id: "other_seller",
      title: "Fremdes Produkt",
      description: "Beschreibung",
      category: "templates",
      price_cents: 1000,
      status: "published",
      moderation_status: "approved",
      moderation_note: null,
    },
  ];
  mocks.state["profiles"] = [
    {
      id: "shop_1",
      display_name: "Testshop",
      handle: "testshop",
      bio: "Anstößige Bio",
      avatar_url: null,
      banner_url: null,
      shop_imprint: null,
      shop_theme: null,
      shop_badges: null,
      banned: false,
      suspended_until: null,
    },
  ];
  mocks.state["listing_files"] = [{ id: "file_1", listing_id: "listing_foreign", file_path: "other/file.zip" }];
  mocks.state["order_items"] = [];
  mocks.state["moderation_warnings"] = [];
  mocks.state["notifications"] = [];
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mocks.reset();
  for (const key of Object.keys(mocks.state)) delete mocks.state[key];
  seed();
  fetchSpy = vi.fn(async () => mocks.aiResponse());
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("triageReport – Schutz fremder Produkte", () => {
  it("lässt ein fremdes Produkt bei Urheberrecht unverändert, auch wenn die KI eine Sperre vorschlägt", async () => {
    mocks.setAiAction("block_listing");

    const result = await triageReport("report_1");

    const listing = mocks.state["listings"]!.find((row) => row.id === "listing_foreign")!;
    expect(listing.status).toBe("published");
    expect(listing.moderation_status).toBe("approved");
    expect(listing.moderation_note).toBeNull();
    const report = mocks.state["reports"]![0]!;
    expect(report.status).toBe("open");
    expect(report.admin_note).toContain("manuelle Prüfung");
    expect(result.handled).toBe(false);
  });

  it("darf eine Meldung nur als unbegründet schließen, ohne das Produkt zu ändern", async () => {
    mocks.setAiAction("dismiss");

    const result = await triageReport("report_1");

    expect(result).toEqual({ handled: true, status: "dismissed", note: "Testbegründung" });
    expect(mocks.state["reports"]![0]!.status).toBe("dismissed");
    expect(mocks.state["listings"]![0]!.status).toBe("published");
    expect(mocks.state["listings"]![0]!.moderation_status).toBe("approved");
  });
});

describe("triageReport – verbotene Produkte", () => {
  beforeEach(() => {
    Object.assign(mocks.state["reports"]![0]!, { reason: "illegal_goods" });
    mocks.setAiAction("forbidden_product");
  });

  it("sperrt und löscht ein verbotenes Produkt sofort inklusive Dateien", async () => {
    const result = await triageReport("report_1");

    expect(result.handled).toBe(true);
    expect(result.status).toBe("resolved");
    expect(mocks.state["listings"]).toEqual([]);
    expect(mocks.state["listing_files"]).toEqual([]);
    expect(mocks.removedPaths).toEqual([["other/file.zip"]]);
    const report = mocks.state["reports"]![0]!;
    expect(report.status).toBe("resolved");
    expect(report.admin_note).toContain("gelöscht");
    expect(mocks.state["notifications"]).toHaveLength(1);
    expect(mocks.state["notifications"]![0]!.user_id).toBe("other_seller");
  });

  it("archiviert ein verkauftes Produkt statt es zu löschen", async () => {
    mocks.state["order_items"] = [{ id: "item_1", listing_id: "listing_foreign" }];

    await triageReport("report_1");

    const listing = mocks.state["listings"]!.find((row) => row.id === "listing_foreign")!;
    expect(listing.status).toBe("archived");
    expect(listing.moderation_status).toBe("rejected");
    expect(mocks.state["reports"]![0]!.admin_note).toContain("archiviert");
    expect(mocks.removedPaths).toEqual([["other/file.zip"]]);
  });
});

describe("triageReport – Shop-Warnung mit 24 Stunden Frist", () => {
  beforeEach(() => {
    Object.assign(mocks.state["reports"]![0]!, {
      target_type: "shop",
      target_id: "shop_1",
      reason: "hate_or_abuse",
    });
    mocks.setAiAction("shop_violation");
  });

  it("warnt den Shop, sperrt ihn nicht und speichert die Frist", async () => {
    const before = Date.now();
    const result = await triageReport("report_1");

    expect(result.handled).toBe(true);
    expect(result.status).toBe("resolved");
    const shop = mocks.state["profiles"]!.find((row) => row.id === "shop_1")!;
    expect(shop.banned).toBe(false);
    const warnings = mocks.state["moderation_warnings"]!;
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.kind).toBe("shop_content");
    expect(warnings[0]!.status).toBe("active");
    expect(warnings[0]!.report_id).toBe("report_1");
    expect(Date.parse(warnings[0]!.deadline_at)).toBeGreaterThanOrEqual(
      before + SHOP_WARNING_HOURS * 3_600_000 - 1000,
    );
    expect(warnings[0]!.content_hash).toBeTruthy();
    expect(mocks.state["reports"]![0]!.status).toBe("resolved");
    expect(mocks.state["notifications"]![0]!.user_id).toBe("shop_1");
    expect(mocks.state["notifications"]![0]!.link).toBe("/einstellungen?section=shop");
    expect(shopWarningDeadline(new Date(warnings[0]!.created_at ?? before))).toBeTruthy();
  });
});

describe("triageReport – Beleidigungen ohne Frist", () => {
  beforeEach(() => {
    Object.assign(mocks.state["reports"]![0]!, {
      target_type: "shop",
      target_id: "shop_1",
      reason: "hate_or_abuse",
    });
    mocks.setAiAction("insult");
  });

  it("verwarnt beim ersten Mal und sperrt das Konto nicht", async () => {
    await triageReport("report_1");

    const warnings = mocks.state["moderation_warnings"]!;
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.kind).toBe("insult");
    expect(warnings[0]!.status).toBe("active");
    expect(warnings[0]!.deadline_at ?? null).toBeNull();
    expect(mocks.state["profiles"]!.find((row) => row.id === "shop_1")!.banned).toBe(false);
    expect(mocks.state["reports"]![0]!.admin_note).toContain("1/3");
  });

  it("sperrt das Konto nach der dritten Verwarnung und schließt alte Verwarnungen", async () => {
    mocks.state["moderation_warnings"] = [
      { id: "w1", user_id: "shop_1", kind: "insult", status: "active" },
      { id: "w2", user_id: "shop_1", kind: "insult", status: "active" },
    ];

    const result = await triageReport("report_1");

    expect(result.handled).toBe(true);
    const shop = mocks.state["profiles"]!.find((row) => row.id === "shop_1")!;
    expect(shop.banned).toBe(true);
    expect(shop.suspended_until).toBeNull();
    const warnings = mocks.state["moderation_warnings"]!;
    expect(warnings).toHaveLength(3);
    expect(warnings.every((warning) => warning.status === "blocked")).toBe(true);
    expect(mocks.state["reports"]![0]!.admin_note).toContain("gesperrt");
    expect(mocks.state["notifications"]!.some((n) => n.title === "Konto gesperrt")).toBe(true);
  });
});
