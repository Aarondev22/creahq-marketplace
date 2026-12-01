import { Link } from "@tanstack/react-router";
import { Home } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/"
      className="group flex shrink-0 items-center gap-2"
      aria-label="CreaHQ home"
    >
      <span className="relative grid h-9 w-9 place-items-center rounded-2xl bg-brand text-primary-foreground brand-glow transition-transform group-hover:[animation:wiggle_0.6s_ease-in-out]">
        <Home className="h-5 w-5" strokeWidth={2.4} />
      </span>
      {!compact && (
        <span className="font-display text-xl font-black tracking-tight text-brand-ink">
          Crea<span className="text-brand">HQ</span>
        </span>
      )}
    </Link>
  );
}
