import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const mocks = vi.hoisted(() => {
  const state: Record<string, Row[]> = {};
  const removedPaths: string[][] = [];
  const cancelCalls: string[] = [];
  const pauseCalls: { userId: string; isPro: boolean; steps: number }[] = [];
  let cancelImpl: (id: string) => Promise<void> = async () => {};
  let pauseImpl: (userId: string, isPro: boolean, steps: number) => Promise<string[]> = async () => [];
  let failInsertTable: string | null = null;

  function build(table: string) {
    let op: "select" | "update" | "delete" | "insert" = "select";
    let payload: Row | Row[] | null = null;
    let returnRows = false;
    const filters: ((row: Row) => boolean)[] = [];

    const builder: any = {
      select() {
        if (op !== "select") returnRows = true;
        return builder;
      },
      update(next: Row) {
        op = "update";
        payload = next;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      insert(rows: Row | Row[]) {
        op = "insert";
        payload = rows;
        return builder;
      },
      eq(column: string, value: unknown) {
        const key = column.startsWith("orders.") ? column.slice("orders.".length) : column;
        filters.push((row) => row[key] === value);
        return builder;
      },
      in(column: string, values: readonly unknown[]) {
        const key = column.startsWith("orders.") ? column.slice("orders.".length) : column;
        filters.push((row) => values.includes(row[key]));
        return builder;
      },
      is(column: string, value: unknown) {
        const key = column.startsWith("orders.") ? column.slice("orders.".length) : column;
        filters.push((row) => (row[key] ?? null) === value);
        return builder;
      },
      lte(column: string, value: unknown) {
        const key = column.startsWith("orders.") ? column.slice("orders.".length) : column;
        filters.push((row) => {
          const left = row[key];
          if (left == null) return false;
          if (typeof left === "string" && typeof value === "string") {
            const leftTime = Date.parse(left);
            const rightTime = Date.parse(value);
            if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return leftTime <= rightTime;
            return left <= value;
          }
          return left <= (value as any);
        });
        return builder;
      },
      not(column: string, _operator: string, value: unknown) {
        if (value === null) filters.push((row) => row[column] !== null && row[column] !== undefined);
        return builder;
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve()
          .then(() => {
            const rows = state[table] ?? [];
            const matched = rows.filter((row) => filters.every((filter) => filter(row)));
            if (op === "select") return { data: matched.map((row) => ({ ...row })), error: null };
            if (op === "update") {
              for (const row of matched) Object.assign(row, payload);
              return { data: returnRows ? matched.map((row) => ({ ...row })) : null, error: null };
            }
            if (op === "insert") {
              if (failInsertTable === table) {
                return { data: null, error: { message: `insert failed:${table}` } };
              }
              const incoming = Array.isArray(payload) ? payload : payload ? [payload] : [];
              const inserted = incoming.map((row, index) => ({
                id: row.id ?? `ins_${table}_${rows.length + index + 1}`,
                ...row,
              }));
              state[table] = [...rows, ...inserted];
              return { data: null, error: null };
            }
            state[table] = rows.filter((row) => !matched.includes(row));
            return { data: null, error: null };
          })
          .then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    state,
    removedPaths,
    cancelCalls,
    pauseCalls,
    setCancel(fn: (id: string) => Promise<void>) {
      cancelImpl = fn;
    },
    setPause(fn: (userId: string, isPro: boolean, steps: number) => Promise<string[]>) {
      pauseImpl = fn;
    },
    setFailInsert(table: string | null) {
      failInsertTable = table;
    },
    reset() {
      for (const key of Object.keys(state)) delete state[key];
      removedPaths.length = 0;
      cancelCalls.length = 0;
      pauseCalls.length = 0;
      cancelImpl = async () => {};
      pauseImpl = async () => [];
      failInsertTable = null;
    },
    admin: {
      from: (table: string) => build(table),
      storage: {
        from: () => ({
          remove: async (paths: string[]) => {
            removedPaths.push(paths);
            return { error: null };
          },
        }),
      },
    },
    stripeCancel(id: string) {
      cancelCalls.push(id);
      return cancelImpl(id);
    },
    pause(userId: string, isPro: boolean, steps: number) {
      pauseCalls.push({ userId, isPro, steps });
      return pauseImpl(userId, isPro, steps);
    },
  };
});

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mocks.admin }));
vi.mock("@/lib/storage-limit-pause.server", () => ({
  pauseListingsOverStorageQuota: mocks.pause,
}));
vi.mock("stripe", () => ({
  default: class {
    subscriptions = { cancel: mocks.stripeCancel };
  },
}));

import { runLifecycleJob } from "@/lib/lifecycle-job.server";

const NOW = new Date("2026-06-01T00:00:00.000Z");
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

beforeEach(() => {
  mocks.reset();
  process.env["STRIPE_SECRET_KEY"] = "sk_test_lifecycle";
  mocks.state["profiles"] = [];
  mocks.state["listings"] = [];
  mocks.state["listing_files"] = [];
  mocks.state["order_items"] = [];
  mocks.state["listing_presaves"] = [];
  mocks.state["notifications"] = [];
  mocks.state["service_orders"] = [];
  mocks.state["service_order_events"] = [];
  mocks.state["disputes"] = [];
  mocks.state["orders"] = [];
});

afterEach(() => {
  delete process.env["STRIPE_SECRET_KEY"];
});

describe("runLifecycleJob – Pro-Ablauf und Add-on", () => {
  it("beendet Pro, kündigt das Add-on und pausiert Produkte über dem Free-Kontingent", async () => {
    mocks.setPause(async () => ["listing_over_quota"]);
    mocks.state["profiles"] = [
      {
        id: "user_1",
        is_pro: true,
        pro_expires_at: daysAgo(1),
        extra_storage_steps: 3,
        storage_addon_stripe_subscription_id: "sub_addon_1",
        storage_addon_status: "active",
        shop_theme: { customCss: ".shop{}" },
        shop_code_paused_at: null,
      },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    expect(mocks.cancelCalls).toEqual(["sub_addon_1"]);
    const profile = mocks.state["profiles"][0]!;
    expect(profile.is_pro).toBe(false);
    expect(profile.extra_storage_steps).toBe(0);
    expect(profile.storage_addon_status).toBe("canceled");
    expect(profile.storage_addon_stripe_subscription_id).toBeNull();
    expect(profile.shop_code_paused_at).toBe(NOW.toISOString());
    expect(mocks.pauseCalls).toContainEqual({ userId: "user_1", isPro: false, steps: 0 });
    expect(summary.expiredProAccounts).toBe(1);
    expect(summary.pausedShopCodes).toBe(1);
    expect(summary.pausedByStorageLimit).toBe(1);
    expect(summary.errors).toEqual([]);
  });

  it("behält die Abo-ID bei Kündigungsfehler und kündigt im nächsten Lauf", async () => {
    mocks.setCancel(async () => {
      throw new Error("Stripe down");
    });
    mocks.state["profiles"] = [
      {
        id: "user_1",
        is_pro: true,
        pro_expires_at: daysAgo(1),
        extra_storage_steps: 2,
        storage_addon_stripe_subscription_id: "sub_addon_1",
        storage_addon_status: "active",
        shop_theme: {},
        shop_code_paused_at: null,
      },
    ];

    const first = await runLifecycleJob({ now: NOW });
    const profile = mocks.state["profiles"][0]!;
    expect(profile.is_pro).toBe(false);
    expect(profile.extra_storage_steps).toBe(0);
    expect(profile.storage_addon_stripe_subscription_id).toBe("sub_addon_1");
    expect(profile.storage_addon_status).toBe("active");
    expect(first.errors.some((entry) => entry.startsWith("addon_cancel:user_1"))).toBe(true);
    // Ein einziger Kündigungsversuch pro Lauf.
    expect(mocks.cancelCalls).toEqual(["sub_addon_1"]);

    mocks.setCancel(async () => {});
    const second = await runLifecycleJob({ now: NOW });
    expect(mocks.cancelCalls).toEqual(["sub_addon_1", "sub_addon_1"]);
    expect(profile.storage_addon_stripe_subscription_id).toBeNull();
    expect(profile.storage_addon_status).toBe("canceled");
    expect(second.expiredProAccounts).toBe(0);
    expect(second.errors).toEqual([]);
  });

  it("lässt aktives Pro und dessen Add-on unangetastet", async () => {
    mocks.state["profiles"] = [
      {
        id: "user_1",
        is_pro: true,
        pro_expires_at: new Date(NOW.getTime() + 10 * DAY_MS).toISOString(),
        extra_storage_steps: 2,
        storage_addon_stripe_subscription_id: "sub_addon_1",
        storage_addon_status: "active",
        shop_theme: { customCss: ".shop{}" },
        shop_code_paused_at: null,
      },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    expect(mocks.cancelCalls).toEqual([]);
    expect(mocks.pauseCalls).toEqual([]);
    expect(summary.expiredProAccounts).toBe(0);
    expect(summary.errors).toEqual([]);
  });
});

describe("runLifecycleJob – Produkt-Pausen und Löschung", () => {
  it("pausiert inaktive Produkte ab Tag 90 und löscht sie erst nach vorheriger Pause", async () => {
    mocks.state["listings"] = [
      {
        id: "old_unsold",
        seller_id: "user_1",
        status: "published",
        moderation_note: null,
        created_at: daysAgo(110),
        lifecycle_reset_at: null,
      },
    ];
    mocks.state["listing_files"] = [{ listing_id: "old_unsold", file_path: "user_1/old_unsold/a.zip" }];

    const first = await runLifecycleJob({ now: NOW });
    const listing = mocks.state["listings"].find((row) => row.id === "old_unsold");
    expect(listing?.status).toBe("draft");
    expect(listing?.moderation_note).toBe("inactivity");
    expect(listing?.pause_reason).toBe("inactivity");
    expect(first.pausedInactiveListings).toBe(1);
    expect(first.deletedUnusedListings).toBe(0);
    expect(mocks.removedPaths).toEqual([]);

    const second = await runLifecycleJob({ now: NOW });
    expect(mocks.state["listings"].find((row) => row.id === "old_unsold")).toBeUndefined();
    expect(mocks.removedPaths).toEqual([["user_1/old_unsold/a.zip"]]);
    expect(second.deletedUnusedListings).toBe(1);
  });

  it("löscht Produkte mit Verkäufen nie automatisch", async () => {
    mocks.state["listings"] = [
      {
        id: "sold_old",
        seller_id: "user_1",
        status: "published",
        moderation_note: null,
        created_at: daysAgo(300),
        lifecycle_reset_at: null,
      },
      {
        id: "sold_paused",
        seller_id: "user_1",
        status: "draft",
        moderation_note: "seller_paused",
        created_at: daysAgo(300),
        lifecycle_reset_at: null,
      },
    ];
    mocks.state["order_items"] = [
      { listing_id: "sold_old", qty: 2, status: "paid" },
      { listing_id: "sold_paused", qty: 1, status: "paid" },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    expect(summary.deletedUnusedListings).toBe(0);
    expect(mocks.state["listings"].map((row) => row.id).sort()).toEqual(["sold_old", "sold_paused"]);
    expect(mocks.state["listings"].find((row) => row.id === "sold_old")?.status).toBe("draft");
  });

  it("löscht ein bereits pausiertes, nie verkauftes Produkt ab Tag 105", async () => {
    mocks.state["listings"] = [
      {
        id: "paused_old",
        seller_id: "user_1",
        status: "draft",
        moderation_note: "seller_paused",
        created_at: daysAgo(105),
        lifecycle_reset_at: null,
      },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    expect(summary.deletedUnusedListings).toBe(1);
    expect(summary.pausedInactiveListings).toBe(0);
    expect(mocks.state["listings"]).toEqual([]);
  });
});

describe("runLifecycleJob – 10-Tage-Treuhand für Service-Aufträge", () => {
  it("nimmt eine Lieferung nach 10 Tagen ohne Meldung ab und stellt die Bestellung auf fulfilled", async () => {
    mocks.state["orders"] = [{ id: "order_1", status: "paid" }];
    mocks.state["service_orders"] = [
      {
        id: "so_1",
        order_id: "order_1",
        buyer_id: "buyer_1",
        seller_id: "seller_1",
        status: "delivered",
        delivered_at: daysAgo(11),
        completed_at: null,
        escrow_released_at: null,
      },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    const order = mocks.state["service_orders"][0]!;
    expect(order.status).toBe("completed");
    expect(order.completed_at).toBe(NOW.toISOString());
    expect(order.escrow_released_at).toBe(NOW.toISOString());
    expect(mocks.state["orders"][0]?.status).toBe("fulfilled");
    expect(mocks.state["service_order_events"]).toHaveLength(1);
    expect(mocks.state["service_order_events"][0]?.event_type).toBe("completed");
    expect(summary.autoCompletedServiceOrders).toBe(1);
    expect(summary.releasedServiceEscrows).toBe(0);
    expect(summary.errors).toEqual([]);
  });

  it("lässt offene Meldungen unangetastet und gibt nur fällige, abgenommene Aufträge frei", async () => {
    mocks.state["orders"] = [
      { id: "order_disputed", status: "paid" },
      { id: "order_done", status: "fulfilled" },
    ];
    mocks.state["disputes"] = [{ id: "d1", order_id: "order_disputed", status: "open" }];
    mocks.state["service_orders"] = [
      {
        id: "so_disputed",
        order_id: "order_disputed",
        buyer_id: "buyer_1",
        seller_id: "seller_1",
        status: "delivered",
        delivered_at: daysAgo(15),
        completed_at: null,
        escrow_released_at: null,
      },
      {
        id: "so_done",
        order_id: "order_done",
        buyer_id: "buyer_2",
        seller_id: "seller_1",
        status: "completed",
        delivered_at: daysAgo(13),
        completed_at: daysAgo(11),
        escrow_released_at: null,
      },
      {
        id: "so_fresh",
        order_id: "order_done",
        buyer_id: "buyer_2",
        seller_id: "seller_1",
        status: "completed",
        delivered_at: daysAgo(3),
        completed_at: daysAgo(2),
        escrow_released_at: null,
      },
    ];

    const summary = await runLifecycleJob({ now: NOW });

    expect(mocks.state["service_orders"].find((row) => row.id === "so_disputed")?.status).toBe("delivered");
    expect(mocks.state["service_orders"].find((row) => row.id === "so_disputed")?.escrow_released_at).toBeNull();
    expect(mocks.state["service_orders"].find((row) => row.id === "so_done")?.escrow_released_at).toBe(NOW.toISOString());
    expect(mocks.state["service_orders"].find((row) => row.id === "so_fresh")?.escrow_released_at).toBeNull();
    expect(summary.autoCompletedServiceOrders).toBe(0);
    expect(summary.releasedServiceEscrows).toBe(1);
    expect(summary.errors).toEqual([]);
  });
});

describe("runLifecycleJob – Pre-Save-Benachrichtigung", () => {
  it("benachrichtigt Pre-Save-Nutzer ab Starttermin genau einmal", async () => {
    mocks.state["listings"] = [
      {
        id: "drop_1",
        seller_id: "seller_1",
        title: "Neuer Drop",
        status: "published",
        moderation_status: "approved",
        created_at: NOW.toISOString(),
        publish_at: new Date(NOW.getTime() - 60_000).toISOString(),
        lifecycle_reset_at: null,
      },
    ];
    mocks.state["listing_presaves"] = [
      { id: "p1", user_id: "u1", listing_id: "drop_1", notified_at: null },
      { id: "p2", user_id: "u2", listing_id: "drop_1", notified_at: null },
      { id: "p3", user_id: "u3", listing_id: "drop_1", notified_at: NOW.toISOString() },
    ];

    const first = await runLifecycleJob({ now: NOW });
    expect(first.notifiedPresaves).toBe(2);
    expect(first.errors).toEqual([]);
    expect(mocks.state["notifications"]).toHaveLength(2);
    expect(mocks.state["notifications"].map((row) => row.user_id).sort()).toEqual(["u1", "u2"]);
    expect(mocks.state["notifications"][0]?.category).toBe("system");
    expect(mocks.state["listing_presaves"].find((row) => row.id === "p1")?.notified_at).toBe(NOW.toISOString());
    expect(mocks.state["listing_presaves"].find((row) => row.id === "p2")?.notified_at).toBe(NOW.toISOString());

    const second = await runLifecycleJob({ now: NOW });
    expect(second.notifiedPresaves).toBe(0);
    expect(second.errors).toEqual([]);
    expect(mocks.state["notifications"]).toHaveLength(2);
  });

  it("benachrichtigt nicht, wenn das Produkt vom Admin pausiert ist", async () => {
    mocks.state["listings"] = [
      {
        id: "drop_paused",
        seller_id: "seller_1",
        title: "Pausierter Drop",
        status: "published",
        moderation_status: "approved",
        created_at: NOW.toISOString(),
        publish_at: new Date(NOW.getTime() - 60_000).toISOString(),
        pause_reason: "admin_paused",
        paused_until: new Date(NOW.getTime() + 3_600_000).toISOString(),
        lifecycle_reset_at: null,
      },
    ];
    mocks.state["listing_presaves"] = [
      { id: "p1", user_id: "u1", listing_id: "drop_paused", notified_at: null },
    ];

    const summary = await runLifecycleJob({ now: NOW });
    expect(summary.notifiedPresaves).toBe(0);
    expect(summary.errors).toEqual([]);
    expect(mocks.state["notifications"]).toEqual([]);
    expect(mocks.state["listing_presaves"][0]?.notified_at).toBeNull();
  });

  it("gibt notified_at bei Benachrichtigungsfehler frei und sendet im nächsten Lauf einmal", async () => {
    mocks.state["listings"] = [
      {
        id: "drop_retry",
        seller_id: "seller_1",
        title: "Drop Retry",
        status: "published",
        moderation_status: "approved",
        created_at: NOW.toISOString(),
        publish_at: new Date(NOW.getTime() - 60_000).toISOString(),
        lifecycle_reset_at: null,
      },
    ];
    mocks.state["listing_presaves"] = [
      { id: "p1", user_id: "u1", listing_id: "drop_retry", notified_at: null },
    ];

    mocks.setFailInsert("notifications");
    const failing = await runLifecycleJob({ now: NOW });
    expect(failing.notifiedPresaves).toBe(0);
    expect(failing.errors.some((entry) => entry.startsWith("presave:drop_retry"))).toBe(true);
    expect(mocks.state["listing_presaves"][0]?.notified_at).toBeNull();
    expect(mocks.state["notifications"]).toEqual([]);

    mocks.setFailInsert(null);
    const retry = await runLifecycleJob({ now: NOW });
    expect(retry.notifiedPresaves).toBe(1);
    expect(retry.errors).toEqual([]);
    expect(mocks.state["notifications"]).toHaveLength(1);
    expect(mocks.state["listing_presaves"][0]?.notified_at).toBe(NOW.toISOString());
  });
});
