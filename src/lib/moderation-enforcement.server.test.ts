import { beforeEach, describe, expect, it, vi } from "vitest";
import { shopContentFingerprint } from "@/lib/report-moderation-rules";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => {
  const state: Record<string, Row[]> = {};
  let nextId = 1;

  function build(table: string) {
    let op: "select" | "update" | "insert" = "select";
    let payload: Row = {};
    const activeFilters: ((row: Row) => boolean)[] = [];

    const execute = () => {
      const rows = state[table] ?? [];
      if (op === "insert") {
        const row = { id: `gen_${nextId++}`, ...payload };
        state[table] = [...rows, row];
        return { data: [row], error: null };
      }
      const matched = rows.filter((row) => activeFilters.every((filter) => filter(row)));
      if (op === "update") {
        for (const row of matched) Object.assign(row, payload);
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
      insert(next: Row) {
        op = "insert";
        payload = next;
        return builder;
      },
      eq(column: string, value: unknown) {
        activeFilters.push((row) => row[column] === value);
        return builder;
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve().then(() => execute()).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    state,
    admin: { from: (table: string) => build(table) },
    reset() {
      for (const key of Object.keys(state)) delete state[key];
      nextId = 1;
    },
  };
});

import { processModerationWarnings } from "@/lib/moderation-enforcement.server";

const NOW = new Date("2026-06-02T10:00:01.000Z");
const DEADLINE = "2026-06-02T10:00:00.000Z";

const profile = {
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
};

beforeEach(() => {
  mocks.reset();
  mocks.state["profiles"] = [{ ...profile }];
  mocks.state["notifications"] = [];
  mocks.state["moderation_warnings"] = [
    {
      id: "w1",
      user_id: "shop_1",
      kind: "shop_content",
      status: "active",
      deadline_at: DEADLINE,
      content_hash: shopContentFingerprint(profile),
    },
  ];
});

describe("processModerationWarnings – Frist abgelaufen", () => {
  it("sperrt den Shop, wenn der Inhalt unverändert ist", async () => {
    const result = await processModerationWarnings(mocks.admin, NOW);

    expect(result.blockedShops).toBe(1);
    expect(result.resolvedShopWarnings).toBe(0);
    expect(result.errors).toEqual([]);
    const shop = mocks.state["profiles"]![0]!;
    expect(shop.banned).toBe(true);
    expect(shop.suspended_until).toBeNull();
    expect(mocks.state["moderation_warnings"]![0]!.status).toBe("blocked");
    expect(mocks.state["notifications"]).toHaveLength(1);
  });

  it("erledigt die Warnung, wenn der Inhalt geändert wurde", async () => {
    mocks.state["profiles"]![0]!.bio = "Neue, saubere Bio";

    const result = await processModerationWarnings(mocks.admin, NOW);

    expect(result.blockedShops).toBe(0);
    expect(result.resolvedShopWarnings).toBe(1);
    expect(mocks.state["profiles"]![0]!.banned).toBe(false);
    expect(mocks.state["moderation_warnings"]![0]!.status).toBe("resolved");
    expect(mocks.state["notifications"]).toEqual([]);
  });

  it("lässt eine noch laufende Frist unangetastet", async () => {
    const beforeDeadline = new Date("2026-06-02T09:00:00.000Z");

    const result = await processModerationWarnings(mocks.admin, beforeDeadline);

    expect(result.blockedShops).toBe(0);
    expect(result.resolvedShopWarnings).toBe(0);
    expect(mocks.state["profiles"]![0]!.banned).toBe(false);
    expect(mocks.state["moderation_warnings"]![0]!.status).toBe("active");
  });
});
