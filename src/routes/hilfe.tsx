import { createFileRoute } from "@tanstack/react-router";
import { FaqStickerBoard } from "@/components/landing/FaqStickerBoard";
export const Route = createFileRoute("/hilfe")({
  head: () => ({ meta: [
    { title: "Hilfe & Fragen — CreaHQ" },
    { name: "description", content: "Antworten zu Service-Paketen, Briefing, Lieferung, Überarbeitung, Abnahme, 10 Tagen Treuhand und 18+-Auszahlung bei CreaHQ." },
    { property: "og:title", content: "Hilfe & Fragen — CreaHQ" },
    { property: "og:description", content: "Wichtige Informationen für Käufer und Verkäufer." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ], links: [{ rel: "canonical", href: "https://creahq.lovable.app/hilfe" }] }), component: FaqStickerBoard,
});
