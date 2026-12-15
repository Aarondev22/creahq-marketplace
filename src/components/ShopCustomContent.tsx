import { buildSandboxDoc, type ShopCode } from "@/lib/shopCode";

export function ShopCustomContent({ code }: { code: ShopCode }) {
  if (!code.html.trim()) return null;
  return <CodeFrame html={code.html} css={code.css} />;
}

export function CodeFrame({ html, css }: { html: string; css: string }) {
  return (
    <iframe
      title="Shop-Bereich"
      sandbox=""
      srcDoc={buildSandboxDoc(html, css)}
      className="mt-6 min-h-[600px] w-full resize-y border-0 bg-card"
    />
  );
}
