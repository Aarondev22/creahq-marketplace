import { Crown } from "lucide-react";

export function FounderBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Founder von CreaHQ"
      className={`inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-brand to-brand-ink px-2 py-0.5 text-xs font-black uppercase tracking-wider text-primary-foreground shadow-sm ${className}`}
    >
      <Crown className="h-3 w-3" />
      Founder
    </span>
  );
}
