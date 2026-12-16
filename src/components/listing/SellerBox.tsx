import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { BadgeCheck, Crown } from "lucide-react";
import type { ListingDetail } from "@/lib/listings.functions";
import { parseBadges, parseTheme } from "@/lib/shopTheme";
import { ShopBadges, accentStyle } from "@/components/ShopFx";
import { SellerLegalNotice } from "@/components/SellerLegalNotice";

export function SellerBox({ seller }: { seller: NonNullable<ListingDetail["seller"]> }) {
  const theme = parseTheme(seller.shop_theme, seller.is_pro);
  const badges = parseBadges(seller.shop_badges, seller.is_pro);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      className="mt-3 rounded-2xl border bg-card p-3"
      style={{
        ...accentStyle(theme),
        borderColor: `color-mix(in oklab, ${theme.accent} 40%, transparent)`,
        background: `linear-gradient(135deg, color-mix(in oklab, ${theme.accent} 10%, var(--card)), var(--card))`,
      }}
    >
      <Link
        to="/shop/$handle"
        params={{ handle: seller.handle ?? "" }}
        className="flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink hover:text-brand"
      >
        <span
          className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-bold text-primary-foreground"
          style={{ background: theme.accent }}
        >
          {seller.avatar_url ? (
            <img src={seller.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            (seller.display_name ?? "?").slice(0, 1).toUpperCase()
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate">Shop: {seller.display_name}</span>
          {seller.is_verified && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
              <BadgeCheck className="h-3.5 w-3.5" /> Geprüfter Creator
            </span>
          )}
          {seller.is_pro && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold-foreground">
              <Crown className="h-3.5 w-3.5" /> Pro
            </span>
          )}
          {seller.handle ? (
            <span className="block text-xs font-medium text-muted-foreground">@{seller.handle}</span>
          ) : null}
        </span>
      </Link>
      {badges.length > 0 && (
        <div className="mt-2">
          <ShopBadges badges={badges} accent={theme.accent} size="sm" />
        </div>
      )}
      <div className="mt-1">
        <SellerLegalNotice imprint={seller.shop_imprint} />
      </div>
    </motion.div>
  );
}
