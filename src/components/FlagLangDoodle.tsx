import { useEffect, useRef, useState } from "react";
import { Eraser, Languages, Paintbrush, X } from "lucide-react";

const LS_LANG = "creahq:lang";
const PALETTE = [
  ["Schwarz", "#111111"], ["Weiß", "#FFFFFF"], ["Dunkelgrau", "#555555"], ["Hellgrau", "#AAAAAA"],
  ["Rot", "#E53935"], ["Dunkelrot", "#8E1B1B"], ["Rosa", "#F06292"], ["Magenta", "#C2185B"],
  ["Orange", "#FB8C00"], ["Hellorange", "#FFB74D"], ["Gelb", "#FDD835"], ["Gold", "#C49A00"],
  ["Dunkelgrün", "#1B5E20"], ["Grün", "#43A047"], ["Hellgrün", "#9CCC65"], ["Türkis", "#00A6A6"],
  ["Cyan", "#26C6DA"], ["Hellblau", "#64B5F6"], ["Blau", "#1E5AA8"], ["Dunkelblau", "#142B70"],
  ["Violett", "#7E57C2"], ["Lila", "#8E24AA"], ["Braun", "#795548"], ["Beige", "#D7CCC8"],
] as const;

export function FlagLangDoodle({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState<string>(PALETTE[0][1]);
  const [size, setSize] = useState(18);
  const [eraser, setEraser] = useState(false);
  const [current, setCurrent] = useState("de");

  useEffect(() => {
    try {
      setCurrent(localStorage.getItem(LS_LANG) || "de");
    } catch {
      setCurrent("de");
    }
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
  }

  function configureBrush(context: CanvasRenderingContext2D) {
    context.globalCompositeOperation = eraser ? "destination-out" : "source-over";
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = size;
    context.lineCap = "round";
    context.lineJoin = "round";
  }

  function startDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    configureBrush(context);
    const p = point(event);
    context.beginPath();
    context.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(p.x, p.y);
  }

  function draw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    configureBrush(context);
    const p = point(event);
    context.lineTo(p.x, p.y);
    context.stroke();
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.globalCompositeOperation = "source-over";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  return (
    <div className="fixed inset-0 z-[100] flex h-[100dvh] flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            <Languages className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-black text-brand-ink sm:text-xl">Flagge malen</h1>
            <p className="text-xs text-muted-foreground">Aktuelle Sprache: {current.toUpperCase()}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-sm font-bold text-brand-ink hover:bg-brand hover:text-primary-foreground"
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">Schließen</span>
        </button>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Farben">
          {PALETTE.map(([name, hex]) => (
            <button
              key={hex}
              type="button"
              onClick={() => {
                setColor(hex);
                setEraser(false);
              }}
              aria-label={name}
              aria-pressed={!eraser && color === hex}
              title={name}
              className={`h-7 w-7 rounded-full border transition ${
                !eraser && color === hex ? "scale-110 border-brand ring-2 ring-brand/40" : "border-border"
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setEraser(false)}
            aria-pressed={!eraser}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
              !eraser ? "bg-brand text-primary-foreground" : "bg-brand-soft text-brand-ink"
            }`}
          >
            <Paintbrush className="h-4 w-4" /> Pinsel
          </button>
          <button
            type="button"
            onClick={() => setEraser(true)}
            aria-pressed={eraser}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
              eraser ? "bg-brand text-primary-foreground" : "bg-brand-soft text-brand-ink"
            }`}
          >
            <Eraser className="h-4 w-4" /> Radierer
          </button>
        </div>
        <label className="flex w-full items-center gap-3 text-xs font-semibold text-muted-foreground sm:ml-auto sm:w-56">
          Größe <input
            type="range"
            min={4}
            max={80}
            value={size}
            onChange={(event) => setSize(Number(event.target.value))}
            className="min-w-0 flex-1 accent-brand"
          /> {size}px
        </label>
      </div>

      <main className="min-h-0 flex-1 p-2 sm:p-4">
        <canvas
          ref={canvasRef}
          width={1440}
          height={900}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={() => { drawingRef.current = false; }}
          onPointerCancel={() => { drawingRef.current = false; }}
          className="h-full w-full touch-none rounded-xl border border-border bg-white shadow-inner"
          aria-label="Zeichenfläche für eine Flagge"
        />
      </main>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 sm:px-6">
        <p className="max-w-3xl text-xs text-muted-foreground">
          Die automatische Flaggen-Erkennung ist vorübergehend deaktiviert. Deine Sprache kannst du über „Schließen“ manuell auswählen.
        </p>
        <button
          type="button"
          onClick={clearCanvas}
          className="rounded-full border border-border px-4 py-2 text-xs font-bold text-brand-ink hover:bg-brand-soft"
        >
          Zeichenfläche leeren
        </button>
      </footer>
    </div>
  );
}
