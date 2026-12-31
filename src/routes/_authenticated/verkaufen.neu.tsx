import { feeForSale } from "@/lib/fees";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PRODUCT_CATEGORIES } from "@/lib/categories";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { ArrowLeft, ChevronLeft, ChevronRight, Check, ImagePlus, X, Download, Star, MoveLeft, MoveRight, FileDown, Palette, Lock, KeyRound, Tag, Share2 } from "lucide-react";
import { ListingGridCard } from "@/components/ListingGridCard";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { buildFileBadge } from "@/lib/file-badge";
import type { ListingCard } from "@/lib/listings.functions";
const ShareDialog = lazy(() => import("@/components/ShareDialog").then((m) => ({ default: m.ShareDialog })));
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { createListing, fetchListingForEdit, fetchOrderBumpOptions, fetchSellerStatus, registerListingFile, removeListingFile, resendConfirmationEmail, saveSellerTaxStatus, updateListing } from "@/lib/seller.functions";
import { SELLER_TAX_STATUS_LABEL, parseStockInput, type SellerTaxStatus } from "@/lib/tax-rules";
import { CARRIERS, PROCESSING_TIMES } from "@/lib/shipping";
import { validatePaidPriceCents } from "@/lib/launch-rules";
import { AUCTION_DURATION_DAYS, validateAuctionSetup } from "@/lib/auction-rules";
import { fromDateTimeLocalInput, toLocalDateTimeInput, validateScheduledPublishAt } from "@/lib/scheduled-publish-rules";
import {
  FREE_LISTING_LIMIT,
  FREE_LISTING_LIMIT_UPGRADED,
  PRO_LISTING_LIMIT,
  PRO_LISTING_LIMIT_UPGRADED,
  SALES_FOR_LISTING_UPGRADE,
  formatStorageUsage,
  getListingLimitError,
  getStorageQuotaError,
  getStorageQuotaLabel,
  sumFileSizes,
} from "@/lib/listing-limits";

export const Route = createFileRoute("/_authenticated/verkaufen/neu")({
  validateSearch: (search: Record<string, unknown>) => ({
    edit: typeof search.edit === "string" ? search.edit : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Neues Listing anlegen — CreaHQ" },
      { name: "description", content: "Lege in wenigen Schritten ein neues Produkt oder eine Dienstleistung auf CreaHQ an." },
      { property: "og:title", content: "Neues Listing anlegen — CreaHQ" },
      { property: "og:description", content: "Lege in wenigen Schritten ein neues Produkt auf CreaHQ an." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewListingPage,
});

type Kind = "digital" | "service";
type BillingInterval = "one_time" | "monthly";
const ALLOWED_DIGITAL_EXTENSIONS = new Set([
  "zip", "rar", "7z", "stl", "obj", "blend", "pdf", "png", "jpg", "jpeg", "svg", "mp3", "wav", "midi", "epub",
]);
const BLOCKED_DANGEROUS_EXTENSIONS = new Set(["exe", "bat", "cmd", "msi", "vbs", "js", "sh", "php"]);
type WizardData = {
  title: string;
  description: string;
  category: string;
  price: string;
  billingInterval: BillingInterval;
  saleType: "fixed" | "auction";
  auctionMinIncrement: string;
  auctionDurationDays: string;
  publishAt: string;
  hasCommercialLicense: boolean;
  commercialSurcharge: string;
  licenseStandardText: string;
  licenseCommercialText: string;
  orderBumpListingId: string;
  generatesLicenseKey: boolean;
  compatibility: string;
  kind: Kind;
  shippingMode: "included" | "extra" | "digital";
  shippingPrice: string;
  location: string;
  condition: string;
  stock: string;
  files: File[];
  downloadFiles: File[];
  shippingCarrier: (typeof CARRIERS)[number];
  processingTime: (typeof PROCESSING_TIMES)[number];
  acceptedRules: boolean;
};

const SIGNED_URL_TTL = 60 * 60 * 24 * 365;
type WizardStepId = "kind" | "basics" | "pricing" | "price" | "commercial" | "commercialSurcharge" | "licenseKey" | "files" | "images";
type WizardStep = { id: WizardStepId; label: string; group: number };
const WIZARD_STEP_META: WizardStep[] = [
  { id: "kind", label: "Art", group: 0 },
  { id: "basics", label: "Basics", group: 1 },
  { id: "pricing", label: "Preismodell", group: 2 },
  { id: "price", label: "4.1 Preis", group: 3 },
  { id: "commercial", label: "4.2 Gewerbliche Lizenz", group: 3 },
  { id: "commercialSurcharge", label: "4.3 Lizenz-Aufpreis", group: 3 },
  { id: "licenseKey", label: "4.4 Lizenzschlüssel", group: 3 },
  { id: "files", label: "4.5 Dateien & Order-Bump", group: 3 },
  { id: "images", label: "Bilder & Check", group: 4 },
];
const STEP_GROUP_LABELS = ["Art", "Basics", "Preismodell", "Preis & Konditionen", "Bilder & Check"];

function NewListingPage() {
  const { edit: editId } = Route.useSearch();
  const [askConfirm, , confirmDialog] = useConfirmDialog();
  const navigate = useNavigate();
  const [step, setStep] = useState<WizardStepId>(editId ? "basics" : "kind");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [data, setData] = useState<WizardData>({
    title: "", description: "", category: "", price: "9.00", billingInterval: "one_time", saleType: "fixed", auctionMinIncrement: "1.00", auctionDurationDays: "7", publishAt: "", kind: "digital",
    hasCommercialLicense: false, commercialSurcharge: "15.00", licenseStandardText: "", licenseCommercialText: "", orderBumpListingId: "", generatesLicenseKey: false, compatibility: "",
    shippingMode: "digital", shippingPrice: "0",
    location: "", condition: "neu", stock: "", files: [], downloadFiles: [],
    shippingCarrier: CARRIERS[0], processingTime: PROCESSING_TIMES[0], acceptedRules: false,
  });
  const steps = useMemo(
    () =>
      WIZARD_STEP_META.filter((item) => {
        if (item.id === "kind") return !editId;
        if (item.id === "commercialSurcharge") return data.hasCommercialLicense;
        return true;
      }),
    [editId, data.hasCommercialLicense],
  );
  const stepIndex = Math.max(0, steps.findIndex((item) => item.id === step));
  const currentStep = steps[stepIndex];
  const [bumpOptions, setBumpOptions] = useState<{ id: string; title: string; price_cents: number }[]>([]);
  const [bumpOptionsLoading, setBumpOptionsLoading] = useState(true);
  const [sellerStatus, setSellerStatus] = useState<Awaited<ReturnType<typeof fetchSellerStatus>> | null>(null);
  const [taxStatusChoice, setTaxStatusChoice] = useState<SellerTaxStatus | null>(null);
  const [shopImprint, setShopImprint] = useState("");
  const [savingImprint, setSavingImprint] = useState(false);
  const [imprintSaved, setImprintSaved] = useState(false);
  const [editingImprint, setEditingImprint] = useState(false);
  const listingLimitReached = !editId && !!sellerStatus && sellerStatus.activeListings >= sellerStatus.listingLimit;
  const [sellerStatusError, setSellerStatusError] = useState(false);
  const [resending, setResending] = useState(false);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [existingDownloadFiles, setExistingDownloadFiles] = useState<{ id: string; file_name: string; size_bytes: number | null }[]>([]);
  const [loadingEdit, setLoadingEdit] = useState(!!editId);
  const [originalPublishAt, setOriginalPublishAt] = useState("");
  const [published, setPublished] = useState<{ id: string; title: string } | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    fetchSellerStatus()
      .then((status) => {
        setSellerStatus(status);
        setTaxStatusChoice(status.taxStatus ?? null);
        setShopImprint(status.shopImprint);
        setImprintSaved(!!status.shopImprint.trim());
      })
      .catch((error: unknown) => {
        setSellerStatusError(true);
        console.warn("Seller status unavailable; fee preview will be omitted.", error);
      });
  }, []);

  useEffect(() => {
    let active = true;
    fetchOrderBumpOptions({ data: { excludeId: editId ?? "" } })
      .then((options) => {
        if (active) setBumpOptions(options);
      })
      .catch((error: unknown) => {
        console.warn("Order bump options unavailable.", error);
      })
      .finally(() => {
        if (active) setBumpOptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [editId]);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    fetchListingForEdit({ data: { id: editId } })
      .then((listing) => {
        if (!active) return;
        if (!listing) {
          toast.error("Listing nicht gefunden oder du hast keine Bearbeitungsrechte.");
          navigate({ to: "/dashboard", search: { tab: "listings" }, replace: true });
          return;
        }
        if (listing.kind !== "digital") {
          toast.error("Dieses frühere Listing ist nicht mehr bearbeitbar. CreaHQ unterstützt derzeit nur digitale Produkte.");
          navigate({ to: "/dashboard", search: { tab: "listings" }, replace: true });
          return;
        }
        const localPublishAt = listing.publish_at ? toLocalDateTimeInput(listing.publish_at) : "";
        setOriginalPublishAt(localPublishAt);
        setData((current) => ({
          ...current,
          title: listing.title,
          description: listing.description ?? "",
          category: listing.category ?? "",
          price: (listing.price_cents / 100).toFixed(2),
          billingInterval: "one_time",
          saleType: listing.sale_type === "auction" ? "auction" : "fixed",
          auctionMinIncrement: ((listing.auction_min_increment_cents ?? 100) / 100).toFixed(2),
          auctionDurationDays: "7",
          publishAt: localPublishAt,
          hasCommercialLicense: listing.has_commercial_license,
          commercialSurcharge: ((listing.commercial_price_cents ?? 0) / 100).toFixed(2),
          licenseStandardText: listing.license_standard_text ?? "",
          licenseCommercialText: listing.license_commercial_text ?? "",
          orderBumpListingId: listing.order_bump_listing_id ?? "",
          generatesLicenseKey: listing.generates_license_key,
          compatibility: listing.compatibility ?? "",
          kind: listing.kind,
          shippingMode: listing.shipping_mode,
          shippingPrice: (listing.shipping_price_cents / 100).toFixed(2),
          location: listing.location ?? "",
          condition: listing.condition ?? "neu",
          stock: listing.stock === null ? "" : String(listing.stock),
          shippingCarrier: CARRIERS.includes(listing.shipping_carrier as (typeof CARRIERS)[number]) ? listing.shipping_carrier as WizardData["shippingCarrier"] : CARRIERS[0],
          processingTime: PROCESSING_TIMES.includes(listing.processing_time as (typeof PROCESSING_TIMES)[number]) ? listing.processing_time as WizardData["processingTime"] : PROCESSING_TIMES[0],
        }));
        setExistingImages(listing.images);
        setExistingDownloadFiles(listing.files);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Listing konnte nicht geladen werden."))
      .finally(() => active && setLoadingEdit(false));
    return () => { active = false; };
  }, [editId, navigate]);

  async function resendMail() {
    setResending(true);
    try {
      const r = await resendConfirmationEmail();
      toast.success(r.already ? "Deine E-Mail ist schon bestätigt." : "Bestätigungsmail verschickt.");
      if (r.already) setSellerStatus((s) => (s ? { ...s, emailConfirmed: true } : s));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Konnte Mail nicht senden");
    } finally {
      setResending(false);
    }
  }

  // Immer oben starten – keine Scroll-Sprünge
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);

  const previews = useMemo(() => data.files.map((f) => URL.createObjectURL(f)), [data.files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const extraStorageSteps = sellerStatus?.isPro ? (sellerStatus?.extraStorageSteps ?? 0) : 0;
  const productFileLimitLabel = getStorageQuotaLabel(!!sellerStatus?.isPro, extraStorageSteps);
  const accountStorageUsedBytes = sellerStatus?.storageUsedBytes ?? sumFileSizes(existingDownloadFiles.map((file) => file.size_bytes));
  const newDownloadBytes = sumFileSizes(data.downloadFiles.map((file) => file.size));
  const totalDownloadBytes = accountStorageUsedBytes + newDownloadBytes;
  const totalDownloadError = getStorageQuotaError(accountStorageUsedBytes, newDownloadBytes, !!sellerStatus?.isPro, extraStorageSteps);
  const previewListing = useMemo<ListingCard>(() => ({
    id: "preview",
    title: data.title || "Dein Titel",
    price_cents: Math.round((parseFloat(data.price.replace(",", ".")) || 0) * 100),
    currency: "EUR",
    cover_url: previews[0] ?? existingImages[0] ?? null,
    category: data.category || null,
    kind: "digital",
    seller_id: "",
    created_at: new Date().toISOString(),
    price_model: "fixed",
    billing_interval: "one_time",
    sale_type: data.saleType,
    file_badge: buildFileBadge(data.downloadFiles.map((file) => ({ name: file.name, size: file.size }))),
  }), [data.title, data.price, data.category, data.saleType, data.downloadFiles, previews, existingImages]);

  function update<K extends keyof WizardData>(key: K, value: WizardData[K]) {
    setData((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  }

  function validateBasics() {
    const e: Record<string, string> = {};
    if (!data.title.trim()) e.title = "Titel ist ein Pflichtfeld.";
    if (!data.category.trim()) e.category = "Bitte wähle eine Kategorie. Sie wird für die Auffindbarkeit deines Produkts benötigt.";
    return e;
  }

  function validatePrice() {
    const e: Record<string, string> = {};
    const p = parseFloat(data.price.replace(",", "."));
    if (!(p >= 0) || (!Number.isInteger(Math.round(p * 100)))) {
      e.price = "Bitte einen gültigen Preis angeben.";
    } else {
      const cents = Math.round(p * 100);
      const priceError = validatePaidPriceCents(cents);
      if (priceError) e.price = priceError;
      if (data.saleType === "auction") {
        const incrementRaw = parseFloat(data.auctionMinIncrement.replace(",", "."));
        const incrementCents = Number.isFinite(incrementRaw) ? Math.round(incrementRaw * 100) : 0;
        const days = Number(data.auctionDurationDays);
        const auctionError = validateAuctionSetup({ startCents: cents, incrementCents, durationDays: days });
        if (auctionError) {
          if (/Startpreis/i.test(auctionError)) e.price = auctionError;
          else if (/Mindestschritt/i.test(auctionError)) e.auctionMinIncrement = auctionError;
          else e.auctionDurationDays = auctionError;
        }
      }
    }
    return e;
  }

  function validateCommercialSurcharge() {
    const e: Record<string, string> = {};
    if (data.hasCommercialLicense) {
      const surcharge = parseFloat(data.commercialSurcharge.replace(",", "."));
      const surchargeCents = Math.round(surcharge * 100);
      if (!(surcharge >= 1) || !Number.isInteger(surchargeCents)) {
        e.commercialSurcharge = "Bitte einen Aufpreis von mindestens 1,00 € angeben.";
      } else if (surchargeCents > 1_000_000) {
        e.commercialSurcharge = "Der Aufpreis ist zu hoch.";
      }
    }
    return e;
  }

  function validateFiles() {
    const e: Record<string, string> = {};
    if (data.kind === "digital" && !data.downloadFiles.length && !existingDownloadFiles.length) {
      e.file = "Bitte mindestens eine Datei hochladen.";
    } else if (data.kind === "digital" && data.downloadFiles.some((file) => file.size === 0)) {
      e.file = "Eine ausgewählte Datei ist leer (0 KB) – bitte gültige Dateien hochladen.";
    } else if (data.kind === "digital" && totalDownloadError) {
      e.file = totalDownloadError;
    }
    return e;
  }

  function validateStock() {
    const e: Record<string, string> = {};
    const parsed = parseStockInput(data.stock);
    if (!parsed.ok) e.stock = parsed.error;
    return e;
  }

  function validateSchedule() {
    const e: Record<string, string> = {};
    const unchanged = Boolean(editId) && data.publishAt === originalPublishAt;
    if (data.publishAt && !unchanged) {
      const iso = fromDateTimeLocalInput(data.publishAt);
      if (!iso) {
        e.publishAt = "Bitte ein gültiges Startdatum angeben.";
      } else {
        const check = validateScheduledPublishAt({ publishAt: iso, now: new Date() });
        if (!check.ok) e.publishAt = check.error ?? "Ungültiges Startdatum.";
      }
    }
    return e;
  }

  function validateStep(id: WizardStepId) {
    const e = id === "basics"
      ? validateBasics()
      : id === "price"
        ? validatePrice()
        : id === "commercialSurcharge"
          ? validateCommercialSurcharge()
          : id === "files"
            ? { ...validateFiles(), ...validateStock() }
            : id === "images"
              ? validateSchedule()
              : {};
    setErrors(e);
    return e;
  }

  function validateAll() {
    const e = {
      ...validateBasics(),
      ...validatePrice(),
      ...validateCommercialSurcharge(),
      ...validateFiles(),
      ...validateStock(),
      ...validateSchedule(),
    };
    setErrors(e);
    return e;
  }

  function goToStep(index: number) {
    const target = steps[Math.min(Math.max(index, 0), steps.length - 1)];
    if (target) setStep(target.id);
  }

  function next() {
    if (Object.keys(validateStep(currentStep.id)).length > 0) return;
    goToStep(stepIndex + 1);
  }

  function moveImage(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= data.files.length) return;
    const arr = [...data.files];
    [arr[i], arr[j]] = [arr[j], arr[i]];
    update("files", arr);
  }

  async function saveShopImprint() {
    if (savingImprint || !shopImprint.trim()) return;
    setSavingImprint(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Bitte melde dich erneut an.");
      const { error } = await supabase
        .from("profiles")
        .update({ shop_imprint: shopImprint.trim() })
        .eq("id", auth.user.id);
      if (error?.code === "42703") {
        throw new Error("Die Datenbankspalte für das Shop-Impressum fehlt. Bitte aktualisiere die Datenbank.");
      }
      if (error) throw new Error("Das Shop-Impressum konnte nicht gespeichert werden.");
      setImprintSaved(true);
      setEditingImprint(false);
      toast.success("Shop-Impressum gespeichert.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Das Shop-Impressum konnte nicht gespeichert werden.");
    } finally {
      setSavingImprint(false);
    }
  }

  async function submit() {
          const validationErrors = validateAll();
      if (Object.keys(validationErrors).length > 0) {
        const target: WizardStepId = validationErrors.price || validationErrors.auctionMinIncrement || validationErrors.auctionDurationDays
          ? "price"
          : validationErrors.commercialSurcharge
            ? (data.hasCommercialLicense ? "commercialSurcharge" : "commercial")
            : validationErrors.title
              ? "basics"
              : validationErrors.file || validationErrors.stock
                ? "files"
                : validationErrors.publishAt
                  ? "images"
                  : editId ? "basics" : "kind";
        if (steps.some((item) => item.id === target)) setStep(target);
        return;
      }
    for (const file of data.downloadFiles) {
      const extension = file.name.toLowerCase().split(".").pop() ?? "";
      if (BLOCKED_DANGEROUS_EXTENSIONS.has(extension)) {
        toast.error("Gefährliche ausführbare Dateien sind nicht erlaubt.");
        return;
      }
      if (!ALLOWED_DIGITAL_EXTENSIONS.has(extension)) {
        toast.error(`Dateityp nicht erlaubt: ${file.name}`);
        return;
      }
    }
    if (totalDownloadError) {
      toast.error(totalDownloadError);
      return;
    }
    if (!data.acceptedRules) { toast.error("Bitte akzeptiere die Verkaufsregeln."); return; }
    if (sellerStatus && !sellerStatus.emailConfirmed) {
      toast.error("Bitte bestätige zuerst deine E-Mail-Adresse.");
      return;
    }
    setSaving(true);
    try {
      if (
        sellerStatus &&
        sellerStatus.taxStatusColumnAvailable &&
        taxStatusChoice &&
        taxStatusChoice !== sellerStatus.taxStatus
      ) {
        await saveSellerTaxStatus({ data: { status: taxStatusChoice } });
        setSellerStatus((status) => (status ? { ...status, taxStatus: taxStatusChoice } : status));
      }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Nicht eingeloggt");

      if (!editId) await supabase.from("user_roles").insert({ user_id: u.user.id, role: "seller" });

      const urls: string[] = [];
      for (const file of data.files.slice(0, Math.max(0, 8 - existingImages.length))) {
        const path = `${u.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error: upErr } = await supabase.storage.from("listing-covers").upload(path, file, { upsert: false });
        if (upErr) throw upErr;
        const { data: signed } = await supabase.storage.from("listing-covers").createSignedUrl(path, SIGNED_URL_TTL);
        if (signed?.signedUrl) urls.push(signed.signedUrl);
      }

      const price_cents = Math.round(parseFloat(data.price.replace(",", ".")) * 100);
      const shipping_price_cents = Math.round(parseFloat(data.shippingPrice.replace(",", ".") || "0") * 100);
      const parsedStock = parseStockInput(data.stock);
      const stock = parsedStock.ok ? parsedStock.stock : null;
      const commercial_price_cents = data.hasCommercialLicense
        ? Math.round(parseFloat(data.commercialSurcharge.replace(",", ".")) * 100)
        : 0;

      const listingData = {
          title: data.title,
          description: data.description,
          category: data.category,
          kind: data.kind,
          priceCents: price_cents,
          priceModel: "fixed" as const,
          billingInterval: "one_time" as const,
          saleType: data.saleType,
          auctionMinIncrementCents: Math.round((parseFloat(data.auctionMinIncrement.replace(",", ".")) || 0) * 100),
          auctionDurationDays: Number(data.auctionDurationDays),
          publishAt: data.publishAt ? fromDateTimeLocalInput(data.publishAt) : null,
          hasCommercialLicense: data.hasCommercialLicense,
          commercialPriceCents: commercial_price_cents,
          licenseStandardText: data.licenseStandardText,
          licenseCommercialText: data.licenseCommercialText,
          orderBumpListingId: data.orderBumpListingId || null,
          generatesLicenseKey: data.generatesLicenseKey,
          compatibility: data.compatibility,
          shippingMode: data.kind === "digital" ? "digital" : data.shippingMode,
          shippingPriceCents: shipping_price_cents,
          location: data.location,
          condition: data.condition,
          stock,
          images: [...existingImages, ...urls],
          acceptedRules: data.acceptedRules,
          shopImprint,
          shippingCarrier: data.shippingCarrier,
          processingTime: data.processingTime,
          downloadFiles: data.downloadFiles.map(({ name, size }) => ({ name, size })),
        };
      const result = editId
        ? await updateListing({ data: { ...listingData, id: editId } })
        : await createListing({ data: listingData });
      if (data.kind === "digital") {
        for (const f of data.downloadFiles) {
          const path = `${u.user.id}/${result.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]/g, "_")}`;
          const { error: fErr } = await supabase.storage.from("listing-files").upload(path, f);
          if (fErr) throw new Error(`Datei ${f.name} konnte nicht hochgeladen werden: ${fErr.message}`);
          try {
            await registerListingFile({
              data: { listingId: result.id, path, fileName: f.name },
            });
          } catch (error) {
            await supabase.storage.from("listing-files").remove([path]);
            throw error;
          }
        }
      }
      if (result.moderation === "pending") {
        toast.warning("Dein Listing wird kurz von uns geprüft \u2014 danach ist es öffentlich sichtbar.");
        navigate({ to: "/dashboard", search: { tab: "listings" } });
        return;
      }
      if (editId) {
        toast.success("Änderungen gespeichert.");
        navigate({ to: "/dashboard", search: { tab: "listings" } });
        return;
      }
      toast.success("Dein Produkt ist jetzt live auf CreaHQ!");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["top-week"] }),
        queryClient.invalidateQueries({ queryKey: ["fresh"] }),
        queryClient.invalidateQueries({ queryKey: ["pro-spotlight"] }),
        queryClient.invalidateQueries({ queryKey: ["hidden-gems"] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
      ]);
      setPublished({ id: result.id, title: data.title });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    } finally { setSaving(false); }
  }

  return (
    <div className="page-shell pb-24 pt-8">
      {confirmDialog}
      <Link
        to="/dashboard"
        search={{ tab: "listings" }}
        className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Zum Dashboard
      </Link>

      <h1 className="mt-5 font-display text-4xl font-black text-brand-ink sm:text-5xl">{editId ? "Listing bearbeiten" : "Neues Listing"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{editId ? "Aktualisiere die Angaben zu deinem Angebot." : "In klaren Schritten online — du kannst später alles ändern."}</p>
      {sellerStatus && !editId && (
        <p className="mt-3 inline-flex rounded-full border border-brand/20 bg-brand-soft/50 px-4 py-2 text-xs font-bold text-brand-ink">
          Heute noch {Math.max(0, sellerStatus.dailyLimit - sellerStatus.todayCount)} von {sellerStatus.dailyLimit} Uploads übrig{sellerStatus.isPro ? " · Pro" : " · Free"}
          {" · "}Produkte {sellerStatus.activeListings}/{sellerStatus.listingLimit}
        </p>
      )}
      {sellerStatus && !editId && (
        <p className="mt-2 text-xs text-muted-foreground">
          {sellerStatus.isPro
            ? `Pro: bis zu ${PRO_LISTING_LIMIT} Produkte, ab ${SALES_FOR_LISTING_UPGRADE} abgeschlossenen Verkäufen ${PRO_LISTING_LIMIT_UPGRADED}. Speicher gesamt: ${getStorageQuotaLabel(true, extraStorageSteps)} pro Konto.`
            : `Free: bis zu ${FREE_LISTING_LIMIT} Produkte, ab ${SALES_FOR_LISTING_UPGRADE} abgeschlossenen Verkäufen ${FREE_LISTING_LIMIT_UPGRADED}. Speicher gesamt: ${getStorageQuotaLabel(false)} pro Konto.`}
          {" "}Abgeschlossene Verkäufe: {sellerStatus.completedSales}.{" "}
          {formatStorageUsage(accountStorageUsedBytes, sellerStatus.isPro, extraStorageSteps)}.
        </p>
      )}
      {listingLimitReached && sellerStatus && (
        <p role="alert" className="mt-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
          {getListingLimitError(sellerStatus.activeListings, sellerStatus.listingLimit)}
          {!sellerStatus.isPro && (
            <>
              {" "}
              <Link to="/pro" className="underline">Zu CreaHQ Pro</Link>
            </>
          )}
        </p>
      )}
      <div className="mt-6 flex items-center gap-2">
        {STEP_GROUP_LABELS.map((label, i) => (
          <div key={label} className="flex-1">
            <div className={`h-2 rounded-full transition-colors ${currentStep.group >= i ? "bg-brand" : "bg-border"}`} />
            <div className={`mt-1.5 hidden text-xs font-bold uppercase tracking-widest sm:block ${currentStep.group >= i ? "text-brand" : "text-muted-foreground"}`}>{label}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 text-xs font-bold uppercase tracking-widest text-brand sm:hidden">
        Schritt {stepIndex + 1} von {steps.length} · {currentStep.label}
      </div>

      {loadingEdit ? <div className="mt-6 h-96 animate-pulse rounded-3xl bg-brand-soft/50" /> : <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          {step === "kind" && (
            <div>
              <h2 className="font-display text-2xl font-black text-brand-ink">Art des Produkts</h2>
              <p className="mt-1 text-sm text-muted-foreground">CreaHQ ist auf digitale Produkte ausgerichtet.</p>
              <div className="mt-5 grid gap-4">
                <KindCard
                  active={data.kind === "digital"}
                  onClick={() => { update("kind", "digital"); update("shippingMode", "digital"); }}
                  icon={<Download className="h-6 w-6" />}
                  title="Digitales Produkt (Instant Download)"
                  desc="Downloads, Templates, Presets, 3D-Dateien, Fonts, Code. Käufer laden sofort nach der Zahlung herunter."
                />
              </div>
            </div>
          )}

          {step === "basics" && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-black text-brand-ink">Basis-Informationen</h2>
              <Field label="Produkttitel" required error={errors.title}>
                <input
                  autoFocus
                  value={data.title}
                  onChange={(e) => update("title", e.target.value)}
                  maxLength={120}
                  placeholder="z.B. Aquarell-Poster Set (5 Motive)"
                  className={inputCls(!!errors.title)}
                />
              </Field>
              <Field label="Beschreibung" hint={`Was ist drin, für wen, welches Format? · ${data.description.length}/2000`}>
                <textarea
                  value={data.description}
                  onChange={(e) => update("description", e.target.value)}
                  maxLength={2000}
                  rows={5}
                  placeholder="Beschreib dein Produkt …"
                  className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm focus:border-brand focus:outline-none"
                />
              </Field>
              <Field label="Kategorie" hint="Wähle die passende Kategorie für dein Produkt.">
                <div className="flex flex-wrap gap-2">
                  {PRODUCT_CATEGORIES.map((category) => {
                    const active = data.category === category.label;
                    return (
                      <button
                        key={category.slug}
                        type="button"
                        onClick={() => update("category", active ? "" : category.label)}
                        aria-pressed={active}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${active ? "border-brand bg-brand text-primary-foreground" : "border-border bg-surface text-brand-ink hover:border-brand/50"}`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        {category.label}
                      </button>
                    );
                  })}
                  {data.category && !PRODUCT_CATEGORIES.some((category) => category.label === data.category) && (
                    <button
                      type="button"
                      onClick={() => update("category", "")}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-brand bg-brand-soft px-3 text-xs font-bold text-brand-ink"
                    >
                      {data.category} <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </Field>
              <Field label="Kompatibel mit (optional)" hint="Zum Beispiel Blender 4.x+, Photoshop, Figma oder Notion.">
                <input
                  value={data.compatibility}
                  onChange={(e) => update("compatibility", e.target.value)}
                  maxLength={200}
                  placeholder="z. B. Blender 4.x+, Photoshop, Figma, Notion"
                  className={inputCls(false)}
                />
              </Field>
            </div>
          )}

          {step === "pricing" && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-black text-brand-ink">Verkaufsart</h2>
              <p className="text-sm text-muted-foreground">Wähle, ob dein Produkt zum Festpreis oder als Auktion verkauft wird. Den Preis legst du im nächsten Schritt fest.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <PlanCard
                  active={data.saleType === "fixed"}
                  onClick={() => update("saleType", "fixed")}
                  title="Einmaliger Kauf"
                  badge="Standard"
                  desc="Der Käufer zahlt einmal und behält den Zugriff auf den Download."
                />
                <PlanCard
                  active={data.saleType === "auction"}
                  onClick={() => update("saleType", "auction")}
                  title="Auktion"
                  badge="Neu"
                  desc="Startpreis festlegen, Gebote empfangen, Höchstgebot gewinnt. Der Gewinner bezahlt nach dem Auktionsende."
                />
              </div>
              {data.saleType === "auction" && (
                <p className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                  Auktionen sind nur für exklusive Einzelstücke / 1-of-1-Lizenzen geeignet — normale Downloads bitte als Festpreis einstellen. Die Auktion hat genau einen Gewinner.
                </p>
              )}
              {data.saleType === "auction" && (
                <div className="grid gap-4 rounded-2xl border border-border bg-surface/60 p-4 sm:grid-cols-2">
                  <Field label="Mindestschritt in €" hint="Mindestens 0,50 €. Jedes neue Gebot muss so viel über dem letzten liegen." error={errors.auctionMinIncrement}>
                    <input
                      type="number"
                      step="0.01"
                      min="0.50"
                      value={data.auctionMinIncrement}
                      onChange={(e) => update("auctionMinIncrement", e.target.value)}
                      className={inputCls(!!errors.auctionMinIncrement)}
                    />
                  </Field>
                  <Field label="Laufzeit" hint="So lange können Käufer bieten. Gebote in den letzten 2 Minuten verlängern um 2 Minuten." error={errors.auctionDurationDays}>
                    <div className="flex flex-wrap gap-2">
                      {AUCTION_DURATION_DAYS.map((days) => (
                        <button
                          key={days}
                          type="button"
                          aria-pressed={data.auctionDurationDays === String(days)}
                          onClick={() => update("auctionDurationDays", String(days))}
                          className={`min-h-9 rounded-full border px-4 text-xs font-bold transition-colors ${data.auctionDurationDays === String(days) ? "border-brand bg-brand text-primary-foreground" : "border-border bg-card text-brand-ink hover:border-brand/50"}`}
                        >
                          {days} {days === 1 ? "Tag" : "Tage"}
                        </button>
                      ))}
                    </div>
                  </Field>
                </div>
              )}
              <p className="rounded-xl bg-brand-soft/60 px-3 py-2 text-xs font-semibold text-brand-ink">
                So sehen es Käufer: {data.saleType === "auction" ? "Auktion · Höchstgebot gewinnt" : "Festpreis · Einmalzahlung"}.
              </p>
              <p className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                Monatliche Produkt-Abos werden nicht mehr angeboten. Auktionen sind der neue Verkaufsweg für besondere Produkte.
              </p>
            </div>
          )}

          {step === "price" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">4.1 Preis</h2>
                <p className="mt-1 text-sm text-muted-foreground">Lege deinen Preis fest. Die Gebühren zeigen wir dir direkt darunter.</p>
              </div>
              <Field
                label={data.saleType === "auction" ? "Startpreis in €" : "Preis in €"}
                hint={data.saleType === "auction" ? "Mindestens 1,00 €. Der Startpreis ist das erste zulässige Gebot." : "0,00 € für ein Freebie oder mindestens 1,00 € für Bezahlartikel"}
                required
                error={errors.price}
              >
                <input
                  type="number" step="0.01" min="0"
                  value={data.price}
                  onChange={(e) => update("price", e.target.value)}
                  className={inputCls(!!errors.price)}
                />
              </Field>
              {(() => {
                const c = Math.round((parseFloat(data.price.replace(",", ".")) || 0) * 100);
                if (c <= 0) return null;
                if (!sellerStatus) {
                  return (
                    <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                      {sellerStatusError ? "Die Gebührenvorschau ist aktuell nicht verfügbar. Die Gebühr wird bei einem Verkauf serverseitig berechnet." : "Gebührenvorschau wird geladen …"}
                    </p>
                  );
                }
                const isPro = sellerStatus.isPro;
                const { feeRate: rate, feeCents: platformFee, payoutCents: sellerPayout } = feeForSale({
                  kind: "digital",
                  priceCents: c,
                  salesThisMonth: sellerStatus.salesThisMonth,
                  isPro,
                });
                return (
                  <div className="space-y-2 rounded-2xl border border-border bg-card p-4 text-sm text-brand-ink">
                    <p className="font-semibold">
                      CreaHQ-Gebühr: <b>{(platformFee / 100).toFixed(2)} €</b> · Dein geschätzter Netto-Anteil: <b className="text-brand">{(sellerPayout / 100).toFixed(2)} €</b>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Berechnet mit {rate} % + {isPro ? "0,30" : "0,40"} €.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Deine {sellerStatus.salesThisMonth} bezahlten Verkäufe in diesem Monat sind in der Staffel berücksichtigt. Der angezeigte Auszahlungsbetrag wird erst nach Abschluss der 10-Tage-Treuhandfrist und Auszahlung verfügbar.
                    </p>
                    {data.saleType === "auction" && (
                      <p className="text-xs font-semibold text-brand">
                        Auktion: Die Gebühr wird auf das finale Höchstgebot berechnet. Diese Vorschau zeigt das Beispiel beim Startpreis.
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {step === "commercial" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">4.2 Gewerbliche Lizenz (optional)</h2>
                <p className="mt-1 text-sm text-muted-foreground">Entscheide, ob Käufer dein Produkt auch kommerziell nutzen dürfen.</p>
              </div>
              <div className="space-y-4 rounded-2xl border border-border bg-surface/60 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => update("hasCommercialLicense", false)}
                    aria-pressed={!data.hasCommercialLicense}
                    className={`rounded-2xl border-2 p-4 text-left transition-colors ${!data.hasCommercialLicense ? "border-brand bg-brand-soft/60" : "border-border bg-card hover:border-brand/50"}`}
                  >
                    <span className="flex items-start gap-2 text-sm font-bold text-brand-ink">
                      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${!data.hasCommercialLicense ? "border-brand bg-brand text-primary-foreground" : "border-border"}`}>
                        {!data.hasCommercialLicense && <Check className="h-3 w-3" />}
                      </span>
                      Nein, nur Standard-Lizenz (Empfohlen)
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">Reicht für 95 % aller Käufer. Kein zusätzlicher Aufwand für dich.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => update("hasCommercialLicense", true)}
                    aria-pressed={data.hasCommercialLicense}
                    className={`rounded-2xl border-2 p-4 text-left transition-colors ${data.hasCommercialLicense ? "border-brand bg-brand-soft/60" : "border-border bg-card hover:border-brand/50"}`}
                  >
                    <span className="flex items-start gap-2 text-sm font-bold text-brand-ink">
                      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${data.hasCommercialLicense ? "border-brand bg-brand text-primary-foreground" : "border-border"}`}>
                        {data.hasCommercialLicense && <Check className="h-3 w-3" />}
                      </span>
                      Ja, gewerbliche Lizenz für Firmen anbieten
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">Firmen zahlen einen fairen Aufpreis für die kommerzielle Nutzung.</span>
                  </button>
                </div>
                <div className="rounded-xl border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                  <p className="font-bold text-brand-ink">Wann wird was gebraucht?</p>
                  <ul className="mt-1.5 list-disc space-y-1.5 pl-4">
                    <li>
                      <strong className="text-brand-ink">Standard (Privat):</strong> Für Hobby, Lernen oder den privaten Bildschirm. Weiterverkauf und kommerzielle Nutzung sind untersagt. Reicht für 95 % aller Käufer!
                    </li>
                    <li>
                      <strong className="text-brand-ink">Gewerblich (Umsatzhebel):</strong> Wenn der Käufer dein Werk für bezahlte Kundenaufträge, YouTube-Monetarisierung, Werbung, Firmen-Präsentationen oder Printmedien nutzen will. Firmen zahlen dafür gerne einen fairen Aufpreis (z. B. +15 € bis +50 €).
                    </li>
                  </ul>
                </div>

                <Field label="Standard-Lizenz (optional)" hint="Maximal 600 Zeichen. Der Text erscheint auf der Produktseite und im Lizenzbereich.">
                  <textarea
                    value={data.licenseStandardText}
                    onChange={(e) => update("licenseStandardText", e.target.value)}
                    maxLength={600}
                    rows={3}
                    placeholder="z. B. Für private Projekte, eigene Nutzung und nicht-kommerzielle Veröffentlichungen."
                    className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm focus:border-brand focus:outline-none"
                  />
                </Field>
              </div>
            </div>
          )}

          {step === "commercialSurcharge" && data.hasCommercialLicense && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">4.3 Lizenz-Aufpreis</h2>
                <p className="mt-1 text-sm text-muted-foreground">Lege fest, was Firmen zusätzlich zur Standard-Lizenz zahlen.</p>
              </div>
              <div className="space-y-4 rounded-2xl border border-border bg-surface/60 p-4">
                <Field label="Lizenz-Aufpreis in €" required hint="Käufer zahlen Basispreis + Aufpreis. Beispiel: 9,00 € Basis + 15,00 € Aufpreis = 24,00 €." error={errors.commercialSurcharge}>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="1"
                    value={data.commercialSurcharge}
                    onChange={(e) => update("commercialSurcharge", e.target.value)}
                    className={inputCls(!!errors.commercialSurcharge)}
                  />
                </Field>
                <Field label="Gewerbliche Lizenz" hint="Maximal 600 Zeichen. Beschreibe, was Firmen mit dem Produkt tun dürfen.">
                  <textarea
                    value={data.licenseCommercialText}
                    onChange={(e) => update("licenseCommercialText", e.target.value)}
                    maxLength={600}
                    rows={3}
                    placeholder="z. B. Für Kundenprojekte, kommerzielle Nutzung und unbegrenzte Endprodukte."
                    className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm focus:border-brand focus:outline-none"
                  />
                </Field>
              </div>
            </div>
          )}

          {step === "licenseKey" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">4.4 Lizenzschlüssel</h2>
                <p className="mt-1 text-sm text-muted-foreground">Nur für Software, Skripte und Plugins mit Schlüsselprüfung.</p>
              </div>
              <div className="rounded-2xl border border-border bg-surface/60 p-4">
                <label className="flex items-start gap-3 rounded-xl border border-border bg-card p-3 text-sm text-brand-ink">
                  <input
                    type="checkbox"
                    checked={data.generatesLicenseKey}
                    onChange={(e) => update("generatesLicenseKey", e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand,#7c3aed)]"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 font-bold"><KeyRound className="h-4 w-4 text-brand" /> Lizenzschlüssel generieren</span>
                    <span className="block text-xs text-muted-foreground">Nur aktivieren, wenn du Software, Skripte oder Plugins (z. B. für Blender oder WordPress) anbietest, die beim Start einen Lizenzschlüssel abfragen. Für ZIP-Dateien, Bilder, PDFs oder Audio einfach deaktiviert lassen.</span>
                    <span className="mt-1 block text-xs text-muted-foreground">Format: CREA-XXXX-XXXX-XXXX. Käufer finden den Schlüssel im Dashboard neben dem Download.</span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {step === "files" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">4.5 Dateien &amp; Order-Bump</h2>
                <p className="mt-1 text-sm text-muted-foreground">{data.kind === "digital" ? "Lade die Datei hoch, die Käufer nach dem Kauf erhalten." : "Lege Versand und Konditionen fest."}</p>
              </div>
              {data.kind === "digital" ? (
                <div className="grid gap-3">
                  <p className="rounded-2xl bg-brand-soft/60 p-4 text-sm text-brand-ink">
                    Digitale Produkte brauchen keinen Versand — Käufer laden die Datei direkt nach dem Kauf herunter.
                  </p>
                  <Field label={`Dateien zum Herunterladen (PDF, ZIP, Bild …) · Speicher gesamt: ${productFileLimitLabel} pro Konto`} required error={errors.file}>
                    <p className="mb-3 rounded-2xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-brand-ink">
                      {formatStorageUsage(totalDownloadBytes, !!sellerStatus?.isPro, extraStorageSteps)}
                    </p>
                    {existingDownloadFiles.length > 0 && (
                      <div className="mb-3 rounded-2xl border border-border bg-card p-4 text-sm">
                        <p className="mb-2 flex items-center gap-2 font-semibold text-brand-ink"><Lock className="h-4 w-4" /> Bereits hochgeladene Dateien bleiben zum Käuferschutz erhalten</p>
                        <ul className="space-y-1 text-muted-foreground">
                          {existingDownloadFiles.map((file) => (
                            <li key={file.id} className="flex flex-wrap items-center justify-between gap-2">
                              <span>{file.file_name}</span>
                              <span className="flex items-center gap-2">
                                {file.size_bytes ? `${(file.size_bytes / (1024 * 1024)).toFixed(1)} MB` : "Größe nicht hinterlegt"}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!(await askConfirm({ title: "Datei entfernen?", description: `Datei „${file.file_name}“ aus dem Speicher entfernen?`, confirmLabel: "Entfernen" }))) return;
                                    try {
                                      await removeListingFile({ data: { fileId: file.id } });
                                      setExistingDownloadFiles((files) => files.filter((f) => f.id !== file.id));
                                      setSellerStatus((status) => status ? { ...status, storageUsedBytes: Math.max(0, status.storageUsedBytes - (file.size_bytes ?? 0)) } : status);
                                      toast.success("Datei entfernt.");
                                    } catch (error) {
                                      toast.error(error instanceof Error ? error.message : "Datei konnte nicht entfernt werden.");
                                    }
                                  }}
                                  className="rounded-full p-2 text-destructive hover:bg-destructive/10"
                                  aria-label={`${file.file_name} entfernen`}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-brand/40 bg-surface px-4 text-sm font-bold text-brand hover:bg-brand-soft/40">
                      <><FileDown className="mr-2 inline h-4 w-4" /> + Weitere Datei zum Bundle hinzufügen</>
                      <input type="file" multiple className="hidden" onChange={(e) => {
                        const selected = Array.from(e.target.files ?? []);
                        if (selected.some((file) => file.size === 0)) { toast.error("Eine Datei ist leer (0 KB) – bitte gültige Dateien auswählen."); return; }
                        update("downloadFiles", [...data.downloadFiles, ...selected]);
                        e.target.value = "";
                      }} />
                    </label>
                    {data.downloadFiles.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {data.downloadFiles.map((file, index) => (
                          <li key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 text-sm">
                            <span className="min-w-0 truncate text-brand-ink">{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</span>
                            <button type="button" onClick={() => update("downloadFiles", data.downloadFiles.filter((_, fileIndex) => fileIndex !== index))} className="shrink-0 rounded-full p-2 text-destructive hover:bg-destructive/10" aria-label={`${file.name} entfernen`}>
                              <X className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className={`mt-3 text-xs font-semibold ${totalDownloadError ? "text-destructive" : "text-muted-foreground"}`}>
                      {formatStorageUsage(totalDownloadBytes, !!sellerStatus?.isPro, extraStorageSteps)}
                      {totalDownloadError ? ` – Limit überschritten. ${totalDownloadError}` : " (alle Produkte zusammen)"}
                    </p>
                  </Field>
                  <Field
                    label="Verfügbarkeit / Stückzahl"
                    hint="Unbegrenzt für normale Downloads oder begrenzte Stückzahl (z. B. 1 für ein Einzelstück, 5, 10)."
                    error={errors.stock}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <ChoiceChip active={!data.stock} onClick={() => update("stock", "")} label="Unbegrenzt" />
                      <ChoiceChip active={!!data.stock} onClick={() => update("stock", data.stock || "1")} label="Begrenzte Stückzahl" />
                    </div>
                    {!!data.stock && (
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={data.stock}
                        onChange={(e) => update("stock", e.target.value)}
                        placeholder="z. B. 1 für Einzelstück, 5, 10"
                        className={`mt-3 ${inputCls(!!errors.stock)}`}
                      />
                    )}
                  </Field>
                  {data.saleType !== "auction" && (
                  <Field label="Order-Bump (optional) – Empfohlenes Zusatzprodukt an der Kasse" hint="Erscheint im Warenkorb als „Häufig dazu gekauft“ – nur für deine eigenen aktiven Produkte.">
                    <select
                      value={data.orderBumpListingId}
                      onChange={(e) => update("orderBumpListingId", e.target.value)}
                      disabled={bumpOptionsLoading}
                      className={inputCls(false)}
                    >
                      <option value="">{bumpOptionsLoading ? "Eigene Produkte laden …" : "Keine Zusatz-Empfehlung"}</option>
                      {data.orderBumpListingId && !bumpOptions.some((option) => option.id === data.orderBumpListingId) && (
                        <option value={data.orderBumpListingId}>Aktuelle Empfehlung (nicht mehr aktiv)</option>
                      )}
                      {bumpOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.title} · {(option.price_cents / 100).toFixed(2)} €
                        </option>
                      ))}
                    </select>
                  </Field>
                  )}
                </div>
              ) : (
                <>
                  <Field label="Versand">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <ChoiceChip active={data.shippingMode === "included"} onClick={() => update("shippingMode", "included")} label="Versand inklusive" />
                      <ChoiceChip active={data.shippingMode === "extra"} onClick={() => update("shippingMode", "extra")} label="Versand extra" />
                    </div>
                  </Field>
                  {data.shippingMode === "extra" && (
                    <Field label="Versandkosten in €">
                      <input type="number" step="0.01" min="0" value={data.shippingPrice} onChange={(e) => update("shippingPrice", e.target.value)} className={inputCls(false)} />
                    </Field>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Versanddienstleister" required>
                      <select value={data.shippingCarrier} onChange={(e) => update("shippingCarrier", e.target.value as WizardData["shippingCarrier"])} className={inputCls(false)}>
                        {CARRIERS.map((carrier) => <option key={carrier} value={carrier}>{carrier}</option>)}
                      </select>
                    </Field>
                    <Field label="Bearbeitungszeit" required>
                      <select value={data.processingTime} onChange={(e) => update("processingTime", e.target.value as WizardData["processingTime"])} className={inputCls(false)}>
                        {PROCESSING_TIMES.map((time) => <option key={time} value={time}>{time}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Ort / Stadt">
                      <input value={data.location} onChange={(e) => update("location", e.target.value)} placeholder="optional" className={inputCls(false)} />
                    </Field>
                    <Field label="Zustand">
                      <select value={data.condition} onChange={(e) => update("condition", e.target.value)} className={inputCls(false)}>
                        <option value="neu">Neu</option>
                        <option value="handgemacht">Handgemacht</option>
                        <option value="gebraucht">Gebraucht</option>
                      </select>
                    </Field>
                    <Field label="Lagerbestand">
                      <input type="number" min="0" value={data.stock} onChange={(e) => update("stock", e.target.value)} placeholder="optional" className={inputCls(false)} />
                    </Field>
                  </div>
                </>
              )}
            </div>
          )}

          {step === "images" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-black text-brand-ink">Bilder &amp; Veröffentlichung</h2>
                <p className="mt-1 text-sm text-muted-foreground">Cover-Bilder: 1 bis 8 Bilder. Das erste Bild ist das Titelbild.</p>
                {existingImages.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {existingImages.map((url, i) => (
                      <div key={url} className="relative overflow-hidden rounded-2xl border border-border bg-surface">
                        <img src={url} alt={`Vorhandenes Bild ${i + 1}`} className="aspect-square w-full object-cover" />
                        {i === 0 && data.files.length === 0 && <span className="absolute left-0 top-0 rounded-br-xl bg-brand px-2 py-1 text-xs font-bold text-primary-foreground">Titelbild</span>}
                        <button type="button" aria-label="Bild entfernen" onClick={() => setExistingImages((images) => images.filter((_, j) => j !== i))} className="absolute right-0 top-0 grid h-9 w-9 place-items-center rounded-bl-xl bg-destructive text-destructive-foreground">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <label className="mt-4 flex cursor-pointer items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-brand/40 bg-brand-soft/40 px-6 py-8 text-base font-bold text-brand-ink transition-colors hover:border-brand hover:bg-brand-soft">
                  <ImagePlus className="h-6 w-6 text-brand" />
                  Fotos hinzufügen
                  <input
                    type="file" accept="image/*" multiple
                    onChange={(e) => update("files", [...data.files, ...Array.from(e.target.files ?? [])].slice(0, Math.max(0, 8 - existingImages.length)))}
                    className="sr-only"
                  />
                </label>

                {data.files.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {data.files.map((f, i) => (
                      <div key={`${f.name}-${i}`} className="relative overflow-hidden rounded-2xl border border-border bg-surface">
                        <img src={previews[i]} alt={f.name} className="aspect-square w-full object-cover" />
                        {i === 0 && (
                          <span className="absolute left-0 top-0 rounded-br-xl bg-brand px-2 py-1 text-xs font-bold text-primary-foreground">Titelbild</span>
                        )}
                        <button
                          type="button" aria-label="Bild entfernen"
                          onClick={() => update("files", data.files.filter((_, j) => j !== i))}
                          className="absolute right-0 top-0 grid h-9 w-9 place-items-center rounded-bl-xl bg-destructive text-destructive-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                        <div className="flex items-center justify-between gap-1 p-1">
                          <button type="button" aria-label="nach vorne" onClick={() => moveImage(i, -1)} disabled={i === 0} className="grid h-9 flex-1 place-items-center rounded-xl bg-card disabled:opacity-30">
                            <MoveLeft className="h-4 w-4" />
                          </button>
                          <button type="button" aria-label="nach hinten" onClick={() => moveImage(i, 1)} disabled={i === data.files.length - 1} className="grid h-9 flex-1 place-items-center rounded-xl bg-card disabled:opacity-30">
                            <MoveRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Field
                label="Startzeitpunkt (optional)"
                hint={`Leer = sofort live. Sonst 1–90 Tage in der Zukunft. Anzeige in deiner lokalen Zeitzone (${typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "lokal"}), Speicherung in UTC.`}
                error={errors.publishAt}
              >
                <input
                  type="datetime-local"
                  value={data.publishAt}
                  onChange={(e) => update("publishAt", e.target.value)}
                  className={inputCls(!!errors.publishAt)}
                />
              </Field>

              <div className="rounded-3xl bg-surface p-5 text-sm">
                <div className="font-display text-lg font-black text-brand-ink">Check</div>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  <li><strong className="text-brand-ink">{data.title || "— kein Titel —"}</strong></li>
                  <li>{data.kind === "digital" ? "Digital" : "Physisch"} · {data.price} € · {existingImages.length + data.files.length} Bild{existingImages.length + data.files.length === 1 ? "" : "er"}</li>
                  {data.kind === "service" && (
                    <li>Versand: {data.shippingMode === "extra" ? `extra (${data.shippingPrice} €)` : "inklusive"}{data.location ? ` · ${data.location}` : ""}</li>
                  )}
                  {data.category && <li>Kategorie: {data.category}</li>}
                </ul>
              </div>

              <p className="rounded-2xl border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
                Impressum und Auszahlungsdaten fragst du erst ab, wenn du im Dashboard „Auszahlung aktivieren“ klickst. Bis dahin kannst du Produkte live stellen, ohne Adresse oder IBAN anzugeben.
              </p>

              {sellerStatus && !sellerStatus.emailConfirmed && (
                <div className="rounded-3xl border-2 border-amber-400/60 bg-amber-50/60 p-5 text-sm dark:bg-amber-500/10">
                  <h2 className="font-display text-lg font-black text-brand-ink">E-Mail bestätigen</h2>
                  <p className="mt-1 text-muted-foreground">
                    Bevor du verkaufen kannst, musst du deine E-Mail-Adresse{sellerStatus.email ? ` (${sellerStatus.email})` : ""} bestätigen.
                  </p>
                  <button
                    type="button"
                    onClick={resendMail}
                    disabled={resending}
                    className="mt-3 min-h-11 rounded-full bg-brand px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
                  >
                    {resending ? "Sende \u2026" : "Bestätigungsmail erneut senden"}
                  </button>
                </div>
              )}

              {sellerStatus && sellerStatus.taxStatusColumnAvailable && (!editId || !sellerStatus.taxStatus) && (
                <div className="rounded-3xl border border-border bg-surface p-5">
                  <h2 className="font-display text-lg font-black text-brand-ink">Steuerstatus</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Wähle einmalig, wie du steuerlich auftrittst. Du bist selbst für deine Steuern verantwortlich. Preise bleiben für Käufer brutto.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(["kleinunternehmer", "business"] as SellerTaxStatus[]).map((status) => (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={taxStatusChoice === status}
                        onClick={() => setTaxStatusChoice(status)}
                        className={`rounded-2xl border-2 p-4 text-left text-sm font-bold transition-colors ${taxStatusChoice === status ? "border-brand bg-brand-soft/60 text-brand-ink" : "border-border bg-card text-brand-ink hover:border-brand/50"}`}
                      >
                        {SELLER_TAX_STATUS_LABEL[status]}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Gespeichert: {sellerStatus.taxStatus ? SELLER_TAX_STATUS_LABEL[sellerStatus.taxStatus] : "noch nicht gewählt"}
                  </p>
                </div>
              )}

              <label className="flex items-start gap-3 rounded-3xl border border-border bg-surface p-5">
                <input
                  type="checkbox"
                  checked={data.acceptedRules}
                  onChange={(e) => update("acceptedRules", e.target.checked)}
                  className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--brand,#7c3aed)]"
                />
                <span className="text-sm text-brand-ink">
                  Ich akzeptiere die{" "}
                  <Link to="/regeln" className="font-bold text-brand underline">Verkaufsregeln</Link>{" "}
                  und bestätige, dass mein Angebot echt und erlaubt ist.
                  {sellerStatus && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Heute angelegt: {sellerStatus.todayCount}/{sellerStatus.dailyLimit} Listings {sellerStatus.isPro ? "(Pro)" : "(Standard)"}
                    </span>
                  )}
                </span>
              </label>
            </div>
          )}

          <div className="sticky bottom-0 z-30 -mx-6 -mb-6 mt-8 flex items-center justify-between gap-3 border-t border-border bg-background/95 p-4 backdrop-blur sm:-mx-8 sm:-mb-8">
            {stepIndex === 0 ? (
              <Link to="/dashboard" search={{ tab: "listings" }} className="inline-flex items-center gap-1 rounded-full border border-border px-5 py-3 text-sm font-bold text-brand-ink">
                Abbrechen
              </Link>
            ) : (
              <button type="button" onClick={() => goToStep(stepIndex - 1)} className="inline-flex items-center gap-1 rounded-full border border-border px-5 py-3 text-sm font-bold text-brand-ink">
                <ChevronLeft className="h-4 w-4" /> Zurück
              </button>
            )}
            {stepIndex < steps.length - 1 ? (
              <button type="button" onClick={next} className="inline-flex items-center gap-1 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground brand-glow">
                Weiter <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" disabled={saving || !data.acceptedRules || listingLimitReached || (!editId && !!sellerStatus && sellerStatus.todayCount >= sellerStatus.dailyLimit)} onClick={submit} className="inline-flex items-center gap-1 rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground brand-glow disabled:opacity-60">
                <Check className="h-4 w-4" /> {saving ? "Speichere …" : editId ? "Änderungen speichern" : data.publishAt ? "Produkt einplanen" : "Produkt jetzt veröffentlichen"}
              </button>
            )}
          </div>
        </motion.div>

        {/* Live-Vorschau */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">So könnte es aussehen</div>
          {step === "images" ? (
            <div className="mt-2 pointer-events-none select-none">
              <ListingGridCard listing={previewListing} />
            </div>
          ) : (
            <div className="mt-2 overflow-hidden rounded-3xl border border-border bg-card">
              <div className="aspect-[4/3] bg-gradient-to-br from-brand-soft to-amber-100/40">
                {previews[0] || existingImages[0] ? <img src={previews[0] ?? existingImages[0]} alt="Vorschau" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-brand/50"><Palette className="h-8 w-8" /></div>}
              </div>
              <div className="p-4">
                <div className="text-xs font-bold uppercase tracking-widest text-brand/70">{data.category || (data.kind === "digital" ? "Digital" : "Physisch")}</div>
                <div className="mt-0.5 line-clamp-2 font-display text-base font-bold text-brand-ink">{data.title || "Dein Titel"}</div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-display text-lg font-black text-brand">{data.saleType === "auction" ? "ab " : ""}{(parseFloat(data.price.replace(",", ".")) || 0).toFixed(2)} €</span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Star className="h-3 w-3" /> neu</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-md bg-brand/10 px-2 py-1 text-xs font-bold text-brand">{data.saleType === "auction" ? "Auktion · Höchstgebot gewinnt" : "Festpreis · Einmalzahlung"}</span>
                  {data.hasCommercialLicense && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-bold text-brand-ink"><Tag className="h-3 w-3" /> Gewerbliche Lizenz</span>
                  )}
                  {data.generatesLicenseKey && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-bold text-brand-ink"><KeyRound className="h-3 w-3" /> Lizenzschlüssel</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>}
      {published && (
        <PublishSuccessDialog
          listing={published}
          onClose={() => navigate({ to: "/dashboard", search: { tab: "listings" } })}
        />
      )}
    </div>
  );
}

function PublishSuccessDialog({ listing, onClose }: { listing: { id: string; title: string }; onClose: () => void }) {
  return (
    <>
      <Suspense fallback={null}>
        <ShareDialog
          open
          target={{
            kind: "product",
            title: listing.title,
            path: `/listing/${listing.id}`,
            shareText: `Schau dir mein neues Produkt auf CreaHQ an:`,
          }}
          onOpenChange={(open) => { if (!open) onClose(); }}
        />
      </Suspense>
    </>
  );
}

function inputCls(hasError: boolean) {
  return `w-full rounded-full border bg-background px-4 py-3 text-sm focus:outline-none ${hasError ? "border-destructive focus:border-destructive" : "border-border focus:border-brand"}`;
}

function Field({ label, required, hint, error, children }: { label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-muted-foreground">
        {label}{required && <span className="ml-1 text-brand">*</span>}
      </label>
      {children}
      {error ? <p className="mt-1.5 text-xs font-semibold text-destructive">{error}</p> : hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function KindCard({ active, onClick, icon, title, desc }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-3xl border-2 p-6 text-left transition-all ${active ? "border-brand bg-brand-soft/60 shadow-lg" : "border-border bg-surface hover:border-brand/50"}`}
    >
      <span className="inline-grid h-12 w-12 place-items-center rounded-2xl bg-brand/15 text-brand">{icon}</span>
      <div className="mt-3 font-display text-xl font-black text-brand-ink">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
      {active && <div className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand"><Check className="h-3.5 w-3.5" /> ausgewählt</div>}
    </button>
  );
}

function ChoiceChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border-2 px-4 py-3 text-sm font-bold transition-colors ${active ? "border-brand bg-brand text-primary-foreground" : "border-border bg-surface text-brand-ink hover:border-brand/50"}`}
    >
      {label}
    </button>
  );
}

function PlanCard({ active, onClick, title, badge, desc }: { active: boolean; onClick: () => void; title: string; badge?: string; desc: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-2xl border-2 p-4 text-left transition-all ${active ? "border-brand bg-brand-soft/60 shadow-sm" : "border-border bg-surface hover:border-brand/50"}`}
    >
      <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-brand-ink">
        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${active ? "border-brand bg-brand text-primary-foreground" : "border-border"}`}>
          {active && <Check className="h-3 w-3" />}
        </span>
        {title}
        {badge && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-brand">{badge}</span>}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">{desc}</span>
    </button>
  );
}
