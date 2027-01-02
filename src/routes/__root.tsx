import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useLocation,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Topbar } from "@/components/topbar/Topbar";
import { Footer } from "@/components/footer/Footer";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { CartProvider } from "@/lib/cart";
import { getInitialLanguage } from "@/lib/locale";
import { I18nProvider } from "@/lib/i18n";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen flex-col">
      <Topbar />
      <div className="flex flex-1 items-center justify-center px-4 py-20">
        <div className="max-w-md text-center">
          <h1 className="font-display text-8xl font-black text-brand">404</h1>
          <h2 className="mt-4 font-display text-2xl font-bold text-brand-ink">Hier wohnt noch nichts</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die Seite gibt's nicht — oder noch nicht. Probier's auf der Startseite.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-full bg-brand px-6 py-3 text-sm font-bold text-primary-foreground brand-glow transition-transform hover:scale-105"
            >
              Zur Startseite
            </Link>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-2xl font-bold text-brand-ink">
          Das hat nicht geklappt.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Bei uns ist was schiefgelaufen. Versuch's nochmal oder zurück zur Startseite.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => { router.invalidate(); reset(); }}
            className="inline-flex items-center justify-center rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-primary-foreground transition-transform hover:scale-105"
          >
            Nochmal versuchen
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-soft"
          >
            Zur Startseite
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "CreaHQ — Marktplatz für Design Service" },
      { name: "description", content: "CreaHQ ist der Marktplatz für kreative Services von echten Anbietern. Pakete wählen, Briefing senden, Lieferung prüfen und mit 10 Tagen Treuhand absichern." },
      { name: "author", content: "CreaHQ" },
      { name: "theme-color", content: "#7c3aed" },
      { name: "msapplication-TileColor", content: "#7c3aed" },
      { property: "og:title", content: "CreaHQ — Marktplatz für Design Service" },
      { property: "og:description", content: "Kreative Services entdecken: Pakete, Briefing, Lieferung und 10 Tage Treuhand." },
      { property: "og:site_name", content: "CreaHQ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "mask-icon", href: "/favicon.svg", color: "#7c3aed" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const THEME_BOOT = `(function(){try{var r=document.documentElement;
var themes={candy:['oklch(0.62 0.24 340)','oklch(0.74 0.2 340)','oklch(0.93 0.06 340)','oklch(0.3 0.1 340)'],
sun:['oklch(0.7 0.18 55)','oklch(0.78 0.16 60)','oklch(0.94 0.07 70)','oklch(0.32 0.09 55)'],
forest:['oklch(0.55 0.16 150)','oklch(0.72 0.16 150)','oklch(0.93 0.06 150)','oklch(0.3 0.09 150)'],
ocean:['oklch(0.58 0.16 230)','oklch(0.72 0.16 230)','oklch(0.93 0.06 230)','oklch(0.3 0.1 230)'],
violet:['oklch(0.52 0.22 295)','oklch(0.7 0.2 295)','oklch(0.92 0.06 295)','oklch(0.3 0.1 295)']};
var t=localStorage.getItem('creahq:hero-theme')||'violet';if(!themes[t])t='violet';
var m=localStorage.getItem('creahq:mode')==='dark'?'dark':'light';
var b=localStorage.getItem('creahq:theme-backgrounds');
r.classList.toggle('dark',m==='dark');
r.dataset.creahqTheme=t;
r.dataset.themeBackgrounds=b==='off'?'off':'on';
var c=themes[t];
r.style.setProperty('--brand',m==='dark'?c[1]:c[0]);
r.style.setProperty('--brand-soft',m==='dark'?c[3]:c[2]);
}catch(e){}})();`;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const location = useLocation();
  const isHome = location.pathname === "/";
  const isShopStudio = location.pathname === "/einstellungen" && location.searchStr.includes("section=studio");

  useEffect(() => {
    try {
      const ref = new URL(window.location.href).searchParams.get("ref");
      if (ref) {
        const clean = ref.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
        if (clean.length >= 4) window.localStorage.setItem("creahq_ref", clean);
      }
    } catch {
      // Referral-Parameter ist optional.
    }
  }, [location.searchStr]);

  useEffect(() => {
    document.documentElement.lang = getInitialLanguage();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <CartProvider>
          <div className={`app-canvas flex min-h-screen flex-col ${isHome ? "is-home" : "is-inner-page"}`}>
            {!isShopStudio && <Topbar />}
            <main className="relative z-0 flex-1">
              {!isHome && (
                <div className="theme-scenery" aria-hidden="true">
                  <span className="theme-motif motif-one" />
                  <span className="theme-motif motif-two" />
                  <span className="theme-motif motif-three" />
                  <span className="theme-motif motif-four" />
                  <span className="paint-splash splash-one" />
                  <span className="paint-splash splash-two" />
                  <span className="paint-splash splash-three" />
                </div>
              )}
              <Outlet />
            </main>
            {!isShopStudio && <Footer />}
            <Toaster />
          </div>
        </CartProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
