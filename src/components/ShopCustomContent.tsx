import { buildSandboxDoc, type ShopCode } from "@/lib/shopCode";

export function ShopCustomContent({ code }: { code: ShopCode }) {
  if (!code.html.trim() && !code.css.trim()) return null;
  return <CodeFrame html={code.html} css={code.css} />;
}

export function CodeFrame({ html, css }: { html: string; css: string }) {
  return (
    <iframe
      title="Shop-Inhaltsfläche"
      sandbox=""
      srcDoc={buildSandboxDoc(html, css)}
      className="min-h-[420px] w-full resize-y border-0 bg-transparent"
    />
  );
}
