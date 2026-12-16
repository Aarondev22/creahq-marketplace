import { motion } from "motion/react";

export function ListingGallery({
  images,
  title,
  activeIndex,
  onActiveChange,
}: {
  images: string[];
  title: string;
  activeIndex: number;
  onActiveChange: (index: number) => void;
}) {
  return (
    <div className="space-y-3">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="aspect-square overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-brand-soft via-card to-surface-warm shadow-[0_20px_50px_-38px_color-mix(in_oklab,var(--brand-ink)_55%,transparent)]"
      >
        {images[activeIndex] && (
          <img src={images[activeIndex]} alt={title} className="h-full w-full object-cover" />
        )}
      </motion.div>
      {images.length > 1 && (
        <div className="grid grid-cols-4 gap-2">
          {images.map((src, index) => (
            <button
              key={`${src}-${index}`}
              type="button"
              onClick={() => onActiveChange(index)}
              aria-label={`Bild ${index + 1} anzeigen`}
              className={`aspect-square overflow-hidden rounded-lg border-2 transition-colors ${
                index === activeIndex ? "border-brand" : "border-border hover:border-brand/50"
              }`}
            >
              <img
                src={src}
                alt={`${title} — Bild ${index + 1}`}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
