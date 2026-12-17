export type BadgeFile = { name: string; size?: number | null };

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1).replace(".", ",")} MB`;
  }
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${Math.max(1, Math.round(bytes))} B`;
}

/** Kleines Badge für Produktkarten: Dateitypen + Gesamtgröße, z. B. "ZIP · 45 MB". */
export function buildFileBadge(files: BadgeFile[]): string | null {
  if (!files || files.length === 0) return null;
  const extensions: string[] = [];
  let totalBytes = 0;
  let hasSize = false;
  for (const file of files) {
    const match = /\.([a-z0-9]{1,6})$/i.exec((file.name ?? "").trim());
    if (match) {
      const ext = match[1].toUpperCase();
      if (!extensions.includes(ext)) extensions.push(ext);
    }
    if (typeof file.size === "number" && file.size > 0) {
      totalBytes += file.size;
      hasSize = true;
    }
  }
  const parts: string[] = [];
  if (extensions.length > 0) {
    const shown = extensions.slice(0, 3).join(" + ");
    parts.push(extensions.length > 3 ? `${shown} +${extensions.length - 3}` : shown);
  }
  if (hasSize) parts.push(formatBytes(totalBytes));
  return parts.length > 0 ? parts.join(" · ") : null;
}
