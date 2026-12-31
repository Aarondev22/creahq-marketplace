import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

type PromptOptions = {
  title: string;
  description?: string;
  inputLabel?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
};

type Request =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void };

/** Ersetzt Browser-confirm()/prompt() durch ein Dialogfenster im Design der App. */
export function useConfirmDialog(): [
  (options: ConfirmOptions) => Promise<boolean>,
  (options: PromptOptions) => Promise<string | null>,
  ReactNode,
] {
  const [request, setRequest] = useState<Request | null>(null);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const askConfirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setValue("");
        setRequest({ kind: "confirm", options, resolve });
      }),
    [],
  );

  const askPrompt = useCallback(
    (options: PromptOptions) =>
      new Promise<string | null>((resolve) => {
        setValue(options.initialValue ?? "");
        setRequest({ kind: "prompt", options, resolve });
      }),
    [],
  );

  function close(result: boolean | string | null) {
    if (!request) return;
    if (request.kind === "confirm") request.resolve(result === true);
    else request.resolve(typeof result === "string" ? result : null);
    setRequest(null);
  }

  const options = request?.options;
  const isPrompt = request?.kind === "prompt";
  const cancelLabel = request?.kind === "confirm" ? (request.options.cancelLabel ?? "Abbrechen") : "Abbrechen";

  const dialog = (
    <AlertDialog
      open={Boolean(request)}
      onOpenChange={(open) => {
        if (!open) close(isPrompt ? null : false);
      }}
    >
      <AlertDialogContent
        className="rounded-3xl border-border bg-card text-card-foreground"
        onOpenAutoFocus={(event) => {
          if (!isPrompt) return;
          event.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-brand-ink">{options?.title ?? ""}</AlertDialogTitle>
          <AlertDialogDescription className={options?.description ? "whitespace-pre-line text-muted-foreground" : "sr-only"}>
            {options?.description ?? (isPrompt ? "Bitte gib einen Wert ein." : "Bitte bestätige deine Auswahl.")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {isPrompt && request && (
          <label className="block text-xs font-bold text-muted-foreground">
            {request.options.inputLabel ?? "Eingabe"}
            <input
              ref={inputRef}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  close(value);
                }
              }}
              placeholder={request.options.placeholder}
              maxLength={300}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground focus:border-brand focus:outline-none"
            />
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction onClick={() => close(isPrompt ? value : true)}>
            {options?.confirmLabel ?? "Bestätigen"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [askConfirm, askPrompt, dialog];
}
