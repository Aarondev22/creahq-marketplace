# Temporal-Workflow: Checkout-Abrechnung

Dieser Workflow bildet die Abrechnung eines digitalen Checkouts ab, wie sie in
`src/lib/checkout.functions.ts` (`createCheckoutSession`) läuft. Die Aktivitäten
rufen die echten, exportierten Funktionen des Projekts auf. Die App selbst
bleibt unverändert und nutzt Temporal erst, wenn sie später verdrahtet wird.

## Was Temporal macht

When a step fails, Temporal retries it. When the process crashes, the workflow resumes from the last saved step instead of starting over. Temporal calls this durable execution, and it is open source (MIT).

## Prozess und Aktivitäten

1. `applyDiscountToLines` (`src/lib/checkout-pricing.ts`): verteilt einen
   prozentualen oder festen Rabatt auf die berechtigten Zeilen.
   Retrybare Fehler: ungültige Rabattdaten, vorübergehende Fehler beim Laden der
   Zeilen, doppelte Rabattanwendung bei abgebrochenem Lauf.
2. `calculateCheckoutTotals` (`src/lib/checkout-pricing.ts`): berechnet
   Produktsumme, Trinkgeld, Käuferschutz (3,2 % + 0,30 €) und Gesamtbetrag.
   Retrybare Fehler: vorübergehende Rechen-/Datenfehler aus vorgelagerten
   Schritten.
3. `calculateTipSplit` (`src/lib/fees.ts`): teilt das Trinkgeld mit der
   gestaffelten Verkaufsgebühr (Prozent + Festanteil + Mindestgebühr) auf.
   Retrybare Fehler: vorübergehend fehlender Pro-Status oder Monatszähler des
   Verkäufers.
4. `feeForSale` (`src/lib/fees.ts`): berechnet Gebühr, Satz und Auszahlung für
   den Verkauf. Retrybare Fehler: vorübergehend nicht lesbarer Monatszähler.
5. `splitGrossForTax` (`src/lib/tax-rules.ts`): rechnet die enthaltene MwSt. aus
   dem Bruttobetrag heraus (0 € bei Kleinunternehmer).
   Retrybare Fehler: vorübergehend nicht lesbarer Steuerstatus.

## Dateien

- `temporal/workflows.mjs`: Der Workflow `checkoutAccountingWorkflow`. Er ruft
  die Aktivitäten nur über `proxyActivities` mit Timeout und Retry-Policy auf
  (Start-Timeout 1 Minute, 1 s Startintervall, Backoff-Faktor 2, maximal 5
  Versuche). Der Workflow enthält keine Netz-, Datei- oder Datenbankzugriffe.
- `temporal/activities.mjs`: Aktivitäten, die die echten Funktionen aus
  `src/lib/checkout-pricing.ts`, `src/lib/fees.ts` und `src/lib/tax-rules.ts`
  importieren und weiterreichen. Alle Beträge sind reine Zahlen, es werden keine
  Secrets, Tokens oder Passwort-Hashes gespeichert.
- `temporal/worker.mjs`: Worker mit `NativeConnection.connect`,
  `loadClientConnectConfig()` aus `@temporalio/envconfig` und `Worker.create`.
- `temporal/starter.mjs`: Starter mit `Client` und `Connection.connect`, der
  den Workflow startet.
- `temporal/server.mjs`: Lokaler Temporal-Server für die Entwicklung mit
  Web UI unter http://localhost:8233. Die Historie liegt nur im Speicher.
- `temporal/check.mjs`: Isolierter Test mit `node:test`, der den echten
  Workflow mit Stand-ins unter echten Aktivitätsnamen auf einem lokalen
  Temporal-Server ausführt. Eine Aktivität wirft beim ersten Aufruf einen Fehler
  und liefert beim zweiten Aufruf ein Ergebnis; der Test prüft Abschluss und
  genau zwei Versuche.

Alle Dateien in `temporal/` sind reines JavaScript (`.mjs`), auch in diesem
TypeScript-Projekt. Die Aktivitäten importieren die `.ts`-Quellen über ihren
`.ts`-Pfad; `tsx` führt sie aus.

## Entwickler-Befehle

Für einen manuellen Lauf drei Terminals öffnen:

```bash
npm run temporal:server   # Terminal 1: lokaler Server, Web UI http://localhost:8233
npm run temporal:worker   # Terminal 2: Worker für die Task Queue
npm run temporal:start    # Terminal 3: Workflow starten
```

Der isolierte Test (kein Server nötig, keine echten Dienste):

```bash
npm run temporal:test
```

## Hinweise

- **Echte Effekte:** `temporal:start` führt die echten Aktivitäten aus. In
  diesem Stand sind das reine Rechenfunktionen; sobald echte Zahlungs-,
  Versand- oder Steuerdienste angebunden sind, löst der Starter echte Aufrufe
  aus. Vorher prüfen, was die Aktivitäten tun.
- **Idempotenz:** Ein Retry kann einen Schritt wiederholen. Aktivitäten, die
  Zahlungen oder Schreibvorgänge auslösen, brauchen einen Idempotency-Key bzw.
  eine Prüfung, ob der Schritt schon ausgeführt wurde (z. B. eine feste
  `workflowId` pro Bestellung).
- **App unverändert:** Bestehender Quellcode wurde nicht geändert. Die App
  nutzt den Workflow erst, wenn er bewusst verdrahtet wird.
- **Web UI:** http://localhost:8233 (nur mit laufendem `temporal:server`)
- **Mehr lernen:** https://learn.temporal.io/getting_started/typescript/
