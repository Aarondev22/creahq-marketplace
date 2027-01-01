export const SERVICE_TIERS = ["basic", "standard", "premium"] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];

export type ServicePackageInput = {
  tier: ServiceTier;
  name: string;
  description: string;
  priceCents: number;
  deliveryDays: number;
  revisions: number;
};

export type ServiceRequirementInput = {
  question: string;
  required: boolean;
};

export type ServiceRequirementSnapshot = ServiceRequirementInput & { id: string };
export type ServiceOrderStatus =
  | "awaiting_brief"
  | "in_progress"
  | "delivered"
  | "revision_requested"
  | "completed"
  | "disputed"
  | "cancelled";

export const SERVICE_ORDER_STATUS_LABEL: Record<ServiceOrderStatus, string> = {
  awaiting_brief: "Wartet auf Briefing",
  in_progress: "In Arbeit",
  delivered: "Geliefert",
  revision_requested: "Überarbeitung angefragt",
  completed: "Abgeschlossen",
  disputed: "Streitfall",
  cancelled: "Storniert",
};

export function validateServicePackages(packages: readonly ServicePackageInput[]): string | null {
  if (packages.length < 1 || packages.length > 3) return "Lege ein bis drei Pakete an.";
  const tiers = new Set(packages.map((pkg) => pkg.tier));
  if (!tiers.has("basic") || tiers.size !== packages.length) {
    return "Jedes Paket braucht eine eindeutige Stufe; Basic ist Pflicht.";
  }
  for (const pkg of packages) {
    if (!SERVICE_TIERS.includes(pkg.tier)) return "Unbekannte Paketstufe.";
    if (!pkg.name.trim() || pkg.name.trim().length > 60) return "Paketnamen dürfen höchstens 60 Zeichen haben.";
    if (pkg.description.length > 800) return "Paketbeschreibungen dürfen höchstens 800 Zeichen haben.";
    if (!Number.isSafeInteger(pkg.priceCents) || pkg.priceCents < 100) return "Jeder Paketpreis muss mindestens 1,00 € betragen.";
    if (!Number.isInteger(pkg.deliveryDays) || pkg.deliveryDays < 1 || pkg.deliveryDays > 90) return "Die Lieferzeit muss zwischen 1 und 90 Tagen liegen.";
    if (!Number.isInteger(pkg.revisions) || pkg.revisions < 0 || pkg.revisions > 20) return "Überarbeitungen müssen zwischen 0 und 20 liegen.";
  }
  return null;
}

export function validateServiceRequirements(requirements: readonly ServiceRequirementInput[]): string | null {
  if (requirements.length < 1 || requirements.length > 8) return "Lege ein bis acht Briefing-Fragen an.";
  if (requirements.some((item) => item.question.trim().length < 3 || item.question.trim().length > 300)) {
    return "Briefing-Fragen müssen zwischen 3 und 300 Zeichen lang sein.";
  }
  if (!requirements.some((item) => item.required)) return "Mindestens eine Briefing-Frage muss verpflichtend sein.";
  return null;
}

export function missingRequiredBriefAnswers(
  requirements: readonly ServiceRequirementSnapshot[],
  answers: Readonly<Record<string, string>>,
): ServiceRequirementSnapshot[] {
  return requirements.filter((requirement) => requirement.required && !String(answers[requirement.id] ?? "").trim());
}

export function serviceOrderDueAt(startedAt: Date, deliveryDays: number): Date {
  const days = Math.min(90, Math.max(1, Math.round(deliveryDays)));
  return new Date(startedAt.getTime() + days * 86_400_000);
}

export function canDeliverService(status: ServiceOrderStatus): boolean {
  return status === "in_progress" || status === "revision_requested";
}

export function canRequestServiceRevision(input: {
  status: ServiceOrderStatus;
  revisionsUsed: number;
  revisionsTotal: number;
}): boolean {
  return input.status === "delivered" && input.revisionsUsed < input.revisionsTotal;
}

export function canCompleteService(status: ServiceOrderStatus): boolean {
  return status === "delivered";
}

export function serviceOrderProgress(status: ServiceOrderStatus): number {
  switch (status) {
    case "awaiting_brief": return 1;
    case "in_progress": return 2;
    case "revision_requested": return 3;
    case "delivered": return 4;
    case "completed": return 5;
    default: return 0;
  }
}
