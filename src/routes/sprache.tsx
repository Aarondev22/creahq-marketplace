import { LanguageSettings } from "@/components/LanguageSettings";
import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";

export const Route = createFileRoute("/sprache")({
  head: () => ({
    meta: [
      { title: "Sprache wählen — CreaHQ" },
      { name: "description", content: "Wähle deine Sprache auf CreaHQ aus einer übersichtlichen, durchsuchbaren Liste." },
      { property: "og:title", content: "Sprache wählen — CreaHQ" },
      { property: "og:description", content: "Sprache auf CreaHQ schnell und übersichtlich einstellen." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SprachePage,
});

function SprachePage() {
  return <PageShell eyebrow="Sprache" title="Sprache wählen"><LanguageSettings /></PageShell>;
}
