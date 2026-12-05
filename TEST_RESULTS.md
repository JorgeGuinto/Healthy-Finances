# Verification results — M0–M4

## M4 vigente — 2026-12-04

Verificación final del código M4:

| Check | Resultado |
|---|---|
| ESLint | PASS, exit 0 |
| TypeScript strict (`tsc --noEmit`) | PASS, exit 0 |
| Vitest | **132/132 PASS**, 4 archivos; 38 nuevas M4 + 94 previas |
| TypeScript build (`tsc -b`) | PASS |
| Vite production build + PWA | PASS, exit 0; 16 archivos precache (~1076 KiB) |

Advertencia no bloqueante: chunk principal 557.16 kB (168.87 kB gzip), superior al umbral recomendado de 500 kB. Tarjetas, obligaciones, planeación y análisis se cargan diferidas. No se ocultó la advertencia.

Los comandos se ejecutaron con los CLI locales de node_modules porque pnpm no está en PATH en este entorno; equivalen a los scripts documentados en README. Sin cambios de dependencias.

Cobertura M4: CRUD/copia/plantillas y meses independientes; agregación/solapamientos; umbrales 79.99/80/99.99/100/100.01; transferencias/pagos/apertura/conciliación excluidos; cuotas MSI y devolución de MSI; partes compartidas y recuperación sin ingreso; refund pendiente/confirmado; esperado/real y frecuencias; metas porcentuales; aportes/retiros/reversión de reserva; exclusividad/capacidad/prioridad de objetivos; patrimonio histórico; filtros y sin categoría; información no contable; respaldo/restauración/reapertura; base Dexie v3 genuina migrada preservando filas; fallos inyectados atómicos y referencia archivada corrupta.

Navegador de producción en localhost:4173: actualización M3→M4 sin borrar datos, alta de presupuesto/fuente esperada/objetivo/meta mensual, designación de transferencia existente, recarga con persistencia, análisis filtrado por tarjeta y posición financiera. Datos exclusivamente sintéticos en demo. 390×844 inspeccionado, sin desbordamiento horizontal de página en análisis, sin errores de consola en los flujos inspeccionados; se volvió al perfil real vacío. Detalles y checklist restante en [M4_DELIVERY.md](M4_DELIVERY.md).

No se declara aceptación física de iPhone ni restauración UI completa; pruebas automáticas verifican migración, round trip y rollback. El selector nativo de fechas/rangos requiere comprobación manual adicional en navegadores objetivo. No se publicó ni se implementó M5.

## Historial de verificaciones anteriores

## M3 — actualización 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 fue completado posteriormente; véase el resultado vigente arriba.

Verified on 2026-12-03. **62 tests pass** across two files: 34 existing financial/persistence tests and 28 card tests. All fixtures are synthetic. Lint, strict typecheck and production build pass. The M0/M1 record below is retained as historical evidence; its deferred-card statements no longer describe the current release.

## M2 automated coverage

Card opening/unknown balances; complete/incomplete breakdowns; ordinary credit purchases; exact 9,000-debt/6,000-payment scenario; partial/pending/duplicate/overpayments; inactive-card restrictions; explicit allocation eligibility and caps; statement version history, corrected dates and invalid-date rollback; unknown remaining amounts; refunds/cashback/charges; reconciliation and stale previews; 399.99/4 rounding; month-end dates; full MSI debt once; billing without new postings; existing plans without duplicate debt; explicit paid status; atomic schedule/refund updates including a fully paid purchase refund; opening schedule mapping/idempotency; optional metadata; backup v2 round trip and malformed graph rejection; mid-write rollback; actual Dexie v1→v2 upgrade preserving IDs/postings; legacy format-1 backup import.

## M2 browser verification

Production preview at localhost:4173, connected Chromium browser. Updated the previously cached M1 app through its **Actualizar ahora** prompt without clearing data. In isolated demo only:

- Created a synthetic card with 30,000 limit, 9,000 debt, 6,000 billed, 2,500 unbilled and 500 future MSI; initial historical statement 6,000 with prior payments explicitly zero.
- Confirmed a 6,000 payment assigned to that statement. UI showed debt **3,000**, available **27,000**, remaining due **0**, historical balance and original required amount still **6,000**.
- Reloaded; saved values persisted and the paid statement no longer appeared in the pending agenda.
- Created a **399.99 / 4** MSI purchase after reviewing **100, 100, 100, 99.99**. Debt became **3,399.99** and available **26,600.01** once.
- Inspected card detail at **390 × 844**; readable stacked controls, two-column metrics and mobile navigation. Reset the viewport afterward.
- No error console entries were reported in the exercised flow. Returned to personal mode; its empty card list remained separate from demo records.

The final statement-date correction was verified by automated tests; its UI was not separately exercised. Production build emits a non-fatal main-chunk warning (~505 kB before gzip). Preview is a local development/verification server, not a published deployment. Browser restoration, exhaustive card edge-case UI coverage, physical iPhone/Safari, accessibility audit, storage stress and multi-tab refresh remain manual acceptance work. See [M2_DELIVERY.md](M2_DELIVERY.md) for repeatable steps and decisions.

# Historical verification results — M0/M1

Verified on 2026-12-02. All test data is synthetic.

## Lint

`pnpm lint`: **PASS**, ESLint 10.16.0 with typescript-eslint 8.74.0. No lint errors or warnings. TypeScript is pinned to 6.0.3 because the parser does not support TypeScript 7 yet. `pnpm peers check`: no peer dependency issues.

## Strict type checking

`pnpm typecheck`: **PASS**, TypeScript strict with noUncheckedIndexedAccess, unused checks and no fallthrough. Domain modules have no React or persistence dependencies.

## Automated financial and persistence tests

`pnpm test`: **34 passed / 34**, one Vitest file, using fake-indexeddb with temporary isolated databases. Covers:

- Exact localized parsing, safe maximum, rejected malformed/negative/unsafe amounts, exact 0.10 + 0.20, signed reconciliation amounts and aggregate overflow.
- Mexico City date/month boundary and invalid/leap calendar dates.
- Empty real profile, seed categories only, asset/liability opening equity, zero opening, pending confirmation, mixed initial dates and duplicate opening rejection.
- Cash expense, income, manual interest, transfer, correct balances, external flow and exclusion of opening/adjustment/internal transfers from spending/income.
- Wrong category, self-transfer, nonpositive amounts, future/pre-baseline dates, unknown accounts and unconfirmed destinations rejected without mutation.
- Concurrent duplicate submission commits exactly one journal.
- Positive, negative and zero reconciliation delta; as-of balance independent of later movements; stale preview rejection; earlier/closed dates rejected on both transfer endpoints.
- Reversal once with preserved original/audit, restoring balances and current-month spending; opening reversal rejected.
- Archive/reactivate without deleting history, blocking postings while archived.
- Category creation, hierarchy integrity and rename preserving ledger references.
- Mid-write injected failure after earlier table writes rolls back all tables and audit.
- Database close/reopen retains balances without reseeding; initial Dexie version 1.
- Backup round trip retains postings, accounts and reconciliations with a restore audit event.
- Corrupt JSON, unknown format versions, unbalanced postings, dangling references, duplicate IDs, semantic inconsistency, wrong profile, invalid/future dates rejected without mutation.
- Mid-restore injected failure rolls back all changes.
- Demo database isolation and rejection of demo restore into real mode.

The M2–M4 operations listed in TEST_CASES.md are **not implemented or claimed tested** (credit expenses/payments/MSI/refunds, statements, loans, recurrences, budgets and goals). Foundational opening-liability behavior is tested; this does not imply a card module exists.

## Production build and static hosting prefix

`pnpm build`: **PASS**. Generates production `dist/`, manifest, PNG/SVG icons, service worker and Workbox runtime. Analysis/Recharts is a lazy chunk; app shell precaches it for offline access. No chunk exceeds the default 500 kB build warning threshold.

Built separately with `VITE_BASE_PATH=/healthy-finances/`: **PASS**. An automated assertion checked manifest `start_url`, `scope`, and prefixed HTML asset links. Rebuilt with the default `/` afterward. Actual GitHub Pages publication was not requested/performed.

## Browser runtime, persistence and layout

Production preview was served on localhost and opened with the connected in-app Chromium browser:

- Empty real mode displayed “Por confirmar”, partial onboarding and no fictitious balances.
- Opened isolated demo through Settings; synthetic accounts and movements loaded.
- Recorded a **$12.34** expense in Alimentación / Snacks, leaving description/nature empty; success displayed only after commit.
- Reloaded: expense persisted; totals were **$35,662.16** net assets, **$1,337.84** expenses, **$12,000.00** income, **$10,662.16** external flow.
- Inspected desktop layout and a **390 × 844** responsive viewport. Mobile navigation, totals and analysis chart/table rendered without visible horizontal overflow. Viewport override reset afterward.
- Analysis table showed 945.50 + 380.00 + 12.34 = 1,337.84, consistent with the dashboard. No error/warning console entries were observed in this flow.
- Stopped the production preview process, reloaded and navigated successfully using the cached app shell. Switched back to real mode: zero registered income/expenses and no demo records. This verifies shell availability without the server; it is not a full airplane-mode/network-device test.
- Production preview servers were stopped after testing. No real profile transactions were created during UI verification.

## Remaining manual acceptance

- Actual iPhone/Safari installation and device testing, VoiceOver/screen-reader walkthrough, comprehensive keyboard/focus checks and all narrow-width/zoom combinations.
- Two deployed builds to exercise the real service-worker update lifecycle, including an open unsaved form.
- Full browser UI backup download/upload/replace flow (validation and atomic replacement are covered by automated service/repository tests).
- All account/reconciliation/reversal UI flows across browsers, storage quota/private browsing/eviction, large datasets and multi-tab visual refresh timing.
- M5 end-to-end regression after the remaining product modules are implemented.

## Resolved issues found during verification

Initial tests found negative zero in empty income totals; normalized via exact sum. Initial tooling selected TypeScript 7, incompatible with the lint parser; pinned TypeScript 6 and retained current ESLint 10. Initial PWA production build required an explicit workbox-window dependency under pnpm's strict resolution; added and locked it. The sandboxed preview could not be reached by the browser; testing used an authorized localhost preview outside the sandbox. No outstanding lint/type/test/build failure remains.


## M4.5 verification — 2026-12-04

- 146 tests passed across 5 files: 132 existing regressions plus 14 initialization tests.
- ESLint and TypeScript compilation passed; Vite production build and PWA generation passed.
- Coverage includes preview without writes, canonical opening/history/MSI accounting, invalid input/references, empty-dataset protection, confirmation, duplicate/stale imports, atomic rollback, persistence/backup, historical refunds and imported debt settlement.
- Build retains the existing warning for a main chunk above 500 kB.
- This pass did not complete browser import acceptance or physical-device testing. The sandbox blocked the localhost HTTP probe; no runtime success is inferred from that probe. Follow the disposable-profile checklist in FINANCIAL_IMPORT_SPEC.md. No real financial data was imported.
