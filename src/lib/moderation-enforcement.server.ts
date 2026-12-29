import {
  INSULT_WARNING_LIMIT,
  evaluateShopWarning,
  planInsultWarning,
  shopContentFingerprint,
  shopWarningDeadline,
  type ReportEnforcement,
} from "@/lib/report-moderation-rules";

// Der Admin-Client ist service_role und untypisiert für neue Tabellen/Spalten.
type AnyDb = any;

const SHOP_CONTENT_COLS =
  "id,display_name,handle,bio,avatar_url,banner_url,shop_imprint,shop_theme,shop_badges";

export type ModerationReport = {
  id: string;
  target_type: string;
  target_id: string;
  reason: string | null;
};

export type EnforcementResult = {
  handled: boolean;
  status?: "resolved" | "dismissed";
  note: string;
};

export async function notifyModerationUser(
  db: AnyDb,
  userId: string,
  payload: { title: string; body: string; link: string },
): Promise<void> {
  try {
    const { error } = await db.from("notifications").insert({
      user_id: userId,
      category: "system",
      title: payload.title,
      body: payload.body,
      link: payload.link,
    });
    if (error) console.warn("[moderation] notification failed", error.message ?? error);
  } catch (error) {
    console.warn("[moderation] notification failed", error);
  }
}

/** Ermittelt das betroffene Konto: Shop-ID direkt, Produkt über den Verkäufer. */
export async function resolveTargetUserId(
  db: AnyDb,
  targetType: string,
  targetId: string,
): Promise<string | null> {
  if (targetType === "shop") {
    const { data } = await db.from("profiles").select("id").eq("id", targetId).maybeSingle();
    return data?.id ?? null;
  }
  if (targetType === "listing") {
    const { data } = await db.from("listings").select("seller_id").eq("id", targetId).maybeSingle();
    return data?.seller_id ?? null;
  }
  return null;
}

async function archiveListing(db: AnyDb, listingId: string, note: string): Promise<void> {
  const { error } = await db
    .from("listings")
    .update({
      status: "archived",
      moderation_status: "rejected",
      moderation_note: note.slice(0, 500),
      moderation_at: new Date().toISOString(),
    })
    .eq("id", listingId);
  if (error) throw error;
}

/**
 * Sperrt und löscht ein verbotenes Produkt.
 * Dateien werden aus dem Speicher entfernt. Hängt eine Bestellung daran,
 * bleibt das Produkt als Archiv-Eintrag erhalten, damit die Treuhand bestehen bleibt.
 */
export async function blockAndDeleteListing(
  db: AnyDb,
  listingId: string,
  note: string,
): Promise<{ found: boolean; sellerId: string | null; archived: boolean }> {
  const { data: listing, error: listingError } = await db
    .from("listings")
    .select("id,seller_id,title")
    .eq("id", listingId)
    .maybeSingle();
  if (listingError) throw listingError;
  if (!listing) return { found: false, sellerId: null, archived: false };

  try {
    const { data: files } = await db
      .from("listing_files")
      .select("file_path")
      .eq("listing_id", listingId);
    const paths = ((files ?? []) as { file_path: string | null }[])
      .map((file) => file.file_path)
      .filter((path): path is string => Boolean(path));
    if (paths.length) {
      try {
        const { error: removeError } = await db.storage.from("listing-files").remove(paths);
        if (removeError) console.warn("[moderation] storage cleanup failed", removeError);
      } catch (error) {
        console.warn("[moderation] storage cleanup failed", error);
      }
    }
    await db.from("listing_files").delete().eq("listing_id", listingId);
  } catch (error) {
    console.warn("[moderation] file cleanup failed", error);
  }

  const { data: usage } = await db
    .from("order_items")
    .select("id")
    .eq("listing_id", listingId)
    .limit(1);
  let archived = Boolean(usage && usage.length > 0);
  if (archived) {
    await archiveListing(db, listingId, `Verbotenes Produkt entfernt: ${note}`);
  } else {
    const { error: deleteError } = await db.from("listings").delete().eq("id", listingId);
    if (deleteError) {
      // Fremdschlüssel (z. B. Abo) verhindern das Löschen: dann archivieren statt Datenverlust.
      archived = true;
      await archiveListing(db, listingId, `Verbotenes Produkt entfernt: ${note}`);
    }
  }

  if (listing.seller_id) {
    await notifyModerationUser(db, listing.seller_id, {
      title: "Produkt entfernt",
      body: `Dein Produkt "${listing.title ?? "Produkt"}" wurde wegen eines verbotenen Inhalts gesperrt und entfernt. Grund: ${note}.`,
      link: "/dashboard",
    });
  }

  return { found: true, sellerId: listing.seller_id ?? null, archived };
}

/** Warnt einen Shop mit 24 Stunden Frist und speichert den Inhalt-Fingerabdruck. */
export async function issueShopWarning(
  db: AnyDb,
  params: { shopId: string; reportId: string; reason: string | null; note: string; now?: Date },
): Promise<{ ok: boolean; deadlineAt?: string }> {
  const now = params.now ?? new Date();
  const { data: profile, error } = await db
    .from("profiles")
    .select(SHOP_CONTENT_COLS)
    .eq("id", params.shopId)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return { ok: false };

  const deadlineAt = shopWarningDeadline(now);
  const contentHash = shopContentFingerprint(profile);
  const { error: insertError } = await db.from("moderation_warnings").insert({
    user_id: params.shopId,
    kind: "shop_content",
    status: "active",
    report_id: params.reportId,
    reason: params.reason ?? null,
    note: params.note.slice(0, 500),
    deadline_at: deadlineAt,
    content_hash: contentHash,
    created_by: "ai_autopilot",
  });
  if (insertError) throw insertError;

  await notifyModerationUser(db, params.shopId, {
    title: "Shop-Inhalt ändern – 24 Stunden Zeit",
    body: `Dein Shop enthält einen anstößigen Inhalt. Bitte ändere ihn innerhalb von 24 Stunden, sonst wird dein Shop gesperrt. Grund: ${params.note}`,
    link: "/einstellungen?section=shop",
  });

  return { ok: true, deadlineAt };
}

/** Warnt bei Beleidigungen ohne Frist; die dritte Verwarnung sperrt das Konto. */
export async function issueInsultWarning(
  db: AnyDb,
  params: { userId: string; reportId: string; reason: string | null; note: string; now?: Date },
): Promise<{ blocked: boolean; warningNumber: number }> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  const { data: activeRows, error: countError } = await db
    .from("moderation_warnings")
    .select("id")
    .eq("user_id", params.userId)
    .eq("kind", "insult")
    .eq("status", "active");
  if (countError) throw countError;

  const plan = planInsultWarning((activeRows ?? []).length, INSULT_WARNING_LIMIT);
  const blocked = plan.action === "block";

  const { error: insertError } = await db.from("moderation_warnings").insert({
    user_id: params.userId,
    kind: "insult",
    status: blocked ? "blocked" : "active",
    report_id: params.reportId,
    reason: params.reason ?? null,
    note: params.note.slice(0, 500),
    created_by: "ai_autopilot",
  });
  if (insertError) throw insertError;

  if (!blocked) {
    await notifyModerationUser(db, params.userId, {
      title: `Verwarnung (${plan.warningNumber} von ${INSULT_WARNING_LIMIT})`,
      body: `Dein Verhalten wurde als Beleidigung gemeldet. Bei der ${INSULT_WARNING_LIMIT}. Verwarnung wird dein Konto gesperrt. Grund: ${params.note}`,
      link: "/dashboard",
    });
    return { blocked: false, warningNumber: plan.warningNumber };
  }

  const { error: banError } = await db
    .from("profiles")
    .update({ banned: true, suspended_until: null })
    .eq("id", params.userId);
  if (banError) throw banError;

  await db
    .from("moderation_warnings")
    .update({ status: "blocked", resolved_at: nowIso })
    .eq("user_id", params.userId)
    .eq("kind", "insult")
    .eq("status", "active");

  await notifyModerationUser(db, params.userId, {
    title: "Konto gesperrt",
    body: `Dein Konto wurde nach ${INSULT_WARNING_LIMIT} Verwarnungen wegen Beleidigungen gesperrt. Grund: ${params.note}`,
    link: "/dashboard",
  });

  return { blocked: true, warningNumber: plan.warningNumber };
}

/**
 * Führt die Regel-Entscheidung aus und aktualisiert die Meldung.
 * Sperre = bestehendes profiles.banned (Treuhand bleibt unberührt).
 */
export async function applyReportEnforcement(
  db: AnyDb,
  params: {
    report: ModerationReport;
    enforcement: ReportEnforcement;
    note: string;
    now?: Date;
  },
): Promise<EnforcementResult> {
  const { report, enforcement, note } = params;
  const nowIso = (params.now ?? new Date()).toISOString();
  const resolveReport = async (adminNote: string, status: "resolved" | "dismissed"): Promise<void> => {
    const { error } = await db
      .from("reports")
      .update({
        status,
        admin_note: adminNote.slice(0, 500),
        resolved_at: nowIso,
        ai_handled: true,
      })
      .eq("id", report.id);
    if (error) throw error;
  };
  const markManual = async (adminNote: string): Promise<EnforcementResult> => {
    const { error } = await db
      .from("reports")
      .update({ admin_note: adminNote.slice(0, 500) })
      .eq("id", report.id);
    if (error) throw error;
    return { handled: false, note: adminNote };
  };

  if (enforcement.action === "dismiss") {
    await resolveReport(`KI: ${note}`, "dismissed");
    return { handled: true, status: "dismissed", note };
  }

  if (enforcement.action === "block_and_delete_listing") {
    const result = await blockAndDeleteListing(db, report.target_id, note);
    if (!result.found) {
      return markManual(`KI: Produkt nicht automatisch gesperrt – manuelle Prüfung nötig – ${note}`);
    }
    const adminNote = result.archived
      ? `KI: Verbotenes Produkt sofort gesperrt und archiviert – ${note}`
      : `KI: Verbotenes Produkt sofort gesperrt und gelöscht – ${note}`;
    await resolveReport(adminNote, "resolved");
    return { handled: true, status: "resolved", note: adminNote };
  }

  if (enforcement.action === "warn_shop") {
    if (report.target_type !== "shop") {
      return markManual(`KI: Shop-Warnung nicht möglich – manuelle Prüfung nötig – ${note}`);
    }
    const result = await issueShopWarning(db, {
      shopId: report.target_id,
      reportId: report.id,
      reason: report.reason,
      note,
      now: params.now,
    });
    if (!result.ok) {
      return markManual(`KI: Shop nicht gefunden – manuelle Prüfung nötig – ${note}`);
    }
    const adminNote = `KI: Shop-Warnung mit 24 Stunden Frist – ${note}`;
    await resolveReport(adminNote, "resolved");
    return { handled: true, status: "resolved", note: adminNote };
  }

  if (enforcement.action === "warn_insult") {
    const userId = await resolveTargetUserId(db, report.target_type, report.target_id);
    if (!userId) {
      return markManual(`KI: Verwarnung nicht möglich (kein Konto gefunden) – manuelle Prüfung nötig – ${note}`);
    }
    const result = await issueInsultWarning(db, {
      userId,
      reportId: report.id,
      reason: report.reason,
      note,
      now: params.now,
    });
    const adminNote = result.blocked
      ? `KI: Konto nach ${INSULT_WARNING_LIMIT} Beleidigungs-Verwarnungen gesperrt – ${note}`
      : `KI: Verwarnung ${result.warningNumber}/${INSULT_WARNING_LIMIT} wegen Beleidigung – ${note}`;
    await resolveReport(adminNote, "resolved");
    return { handled: true, status: "resolved", note: adminNote };
  }

  const manualNote = (enforcement.requestedBlock
    ? `KI: Produkt nicht automatisch gesperrt – manuelle Prüfung nötig – ${note}`
    : `KI: manuelle Prüfung nötig – ${note}`
  ).slice(0, 500);
  return markManual(manualNote);
}

/**
 * Läuft im täglichen Lebenszyklus-Job:
 * Abgelaufene Shop-Warnungen prüfen. Inhalt geändert -> erledigt, unverändert -> Shop sperren.
 */
export async function processModerationWarnings(
  db: AnyDb,
  now: Date = new Date(),
): Promise<{ blockedShops: number; resolvedShopWarnings: number; errors: string[] }> {
  const nowIso = now.toISOString();
  const result = { blockedShops: 0, resolvedShopWarnings: 0, errors: [] as string[] };

  let warnings: {
    id: string;
    user_id: string;
    content_hash: string | null;
    deadline_at: string | null;
  }[] = [];
  try {
    const { data, error } = await db
      .from("moderation_warnings")
      .select("id,user_id,content_hash,deadline_at,status,kind")
      .eq("status", "active")
      .eq("kind", "shop_content");
    if (error) throw error;
    warnings = (data ?? []) as typeof warnings;
  } catch (error) {
    result.errors.push(`moderation_warnings: ${error instanceof Error ? error.message : String(error)}`);
    return result;
  }

  for (const warning of warnings) {
    const deadline = warning.deadline_at ? Date.parse(warning.deadline_at) : Number.NaN;
    if (!Number.isFinite(deadline) || deadline > now.getTime()) continue;
    try {
      const { data: profiles, error: profileError } = await db
        .from("profiles")
        .select(SHOP_CONTENT_COLS)
        .eq("id", warning.user_id);
      if (profileError) throw profileError;
      const profile = (profiles ?? [])[0] ?? null;
      const currentHash = profile ? shopContentFingerprint(profile) : null;
      const decision = evaluateShopWarning({
        contentHash: warning.content_hash,
        currentHash,
        deadlineAt: warning.deadline_at,
        now: now.getTime(),
      });
      if (decision === "pending") continue;

      if (decision === "resolved") {
        const { error } = await db
          .from("moderation_warnings")
          .update({ status: "resolved", resolved_at: nowIso })
          .eq("id", warning.id);
        if (error) throw error;
        result.resolvedShopWarnings += 1;
        continue;
      }

      const { error: banError } = await db
        .from("profiles")
        .update({ banned: true, suspended_until: null })
        .eq("id", warning.user_id);
      if (banError) throw banError;
      const { error: updateError } = await db
        .from("moderation_warnings")
        .update({ status: "blocked", resolved_at: nowIso })
        .eq("id", warning.id);
      if (updateError) throw updateError;
      await notifyModerationUser(db, warning.user_id, {
        title: "Shop gesperrt",
        body: "Die 24-Stunden-Frist für die Änderung deines Shop-Inhalts ist abgelaufen. Dein Shop wurde gesperrt.",
        link: "/dashboard",
      });
      result.blockedShops += 1;
    } catch (error) {
      result.errors.push(
        `moderation_warning:${warning.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return result;
}
