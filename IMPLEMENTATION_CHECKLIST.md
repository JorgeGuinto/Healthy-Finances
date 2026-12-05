# Implementation checklist

Estado 2026-12-04: M0–M4 implementados; aceptación M5 pendiente. Véanse M3_DELIVERY.md, M4_DELIVERY.md y TEST_RESULTS.md.

## M0 — Foundation
- [x] Inspect workspace and read all eight specifications (original files preserved).
- [x] Record scope, ambiguities and architectural decisions.
- [x] React/TypeScript strict/Vite/Tailwind scaffold and locked dependencies.
- [x] Responsive Spanish navigation, design system and empty states.
- [x] PWA manifest, icons, offline shell and explicit update prompt.
- [x] Lint, typecheck, test and production build scripts; README.

## M1 — First usable local prototype
- [x] Safe integer cents, explicit MXN parsing and Mexico City calendar dates.
- [x] Balanced canonical ledger and typed validation errors.
- [x] Atomic Dexie repository, schema version and ownership boundaries.
- [x] Asset account setup, optional unknown balance, opening equity, archive/rename.
- [x] Seed editable hierarchical categories only; never seed real-mode balances.
- [x] Expenses, income, interest and transfers with idempotency.
- [x] Movement search/filter, details and audited reversal.
- [x] Dashboard derived from ledger; partial/mixed-date warnings.
- [x] Reconciliation with preview, stored expected/observed and equity adjustment.
- [x] Versioned validated backup, preview and atomic replacement.
- [x] Isolated optional synthetic demo.
- [x] Financial invariant and repository rollback/restore tests.
- [x] Verify runtime, persistence and production build; document verification limits.

## M2 — Credit card management
- [x] Review specifications and baseline; preserve M0/M1 implementation.
- [x] Card configuration, reviewed opening balances, unknown metadata and lifecycle states.
- [x] Canonical credit purchases, pending/confirmed payments and explicit statement allocations.
- [x] Immutable statement versions, historical amounts and remaining payment agenda.
- [x] Exact MSI schedules, existing plans without new debt, separate billed/paid tracking.
- [x] Atomic linked refunds and schedule corrections, cashback and financial charges.
- [x] Reconciliation, reported available credit and discrepancy indicators.
- [x] Spanish card forms/detail, quick credit/MSI entry and dashboard/analysis integration.
- [x] Dexie v1→v2 migration and backward-compatible backup validation/restore.
- [x] 62 automated tests, lint, strict typecheck and production build.
- [x] Browser creation/payment/reload/MSI flow in isolated demo; 390px layout inspected.
- [x] README, decisions, schema notes and test evidence updated.
- [x] Versioned period/closing-date corrections; reject duplicate cuts and invalidated payment allocations atomically.
- [ ] Complete manual acceptance, including physical iPhone and UI backup restore.

## Milestones M3–M5
- [x] M3: recurrences, occurrences, personal loans, shared purchases and refund recovery.
- [x] M4: allocated analysis, budgets/templates, expected income, savings goals, historical position and dashboard integration.
- [ ] M5: full regression, iPhone/desktop manual acceptance and deployment.

See TEST_RESULTS.md for evidence; checked items mean implemented and verified as described there.

## Milestone delivery notes — 2026-12-02

**M0 completed.** Added package/lockfile, strict TypeScript, Vite/Tailwind/PWA configuration, ESLint/formatter, Spanish responsive navigation and shared UI, icons, README and decision log. Lint, typecheck and production build pass. Desktop and 390px browser views inspected; no physical iPhone claim.

**M1 completed.** Added domain, application port/services, atomic Dexie adapter/schema v1, accounts/transactions/dashboard/settings/basic-analysis features and synthetic-only tests/demo. All 34 tests pass; browser expense persisted after reload and cached shell loaded with server stopped. Scope assumptions and full-graph persistence tradeoff are in DECISIONS.md. Remaining manual verification is listed in TEST_RESULTS.md.

**M2 implementation — 2026-12-03:** Card/statement/payment/MSI vertical slices implemented and verified with 62 tests and the browser scenarios in TEST_RESULTS.md. Remaining manual acceptance is explicitly listed above; do not treat it as completed. Continue M3–M5 only when requested.



## M4 completion checklist — 2026-12-04
- [x] Review original specifications, M4 request and working M0–M3 baseline.
- [x] Pure domain reporting/planning and atomic application service.
- [x] Budgets CRUD, overlap prevention, month copy and templates.
- [x] Expected income frequencies and monthly plan without fictitious cash.
- [x] Periodic targets, designated savings/reversals and nonduplicated goal reserves.
- [x] Filtered analytics, refunds/MSI and dated net worth coverage.
- [x] Spanish responsive screens, numerical chart alternatives and dashboard links.
- [x] Additive v4 persistence, legacy backup normalization and rollback tests.
- [x] 38 M4 tests plus 94 regressions; production demo persistence and 390px inspection.
- [x] Calculation decisions, limitations and manual acceptance documented in M4_DELIVERY.md.
- [ ] Physical iPhone and remaining M5 acceptance scenarios.


## M4.5

- [x] Revisar especificaciones y conservar servicios/ledger existentes.
- [x] Formato canónico v1, JSON Schema y ejemplo completo sintético.
- [x] Validación y preview sin escritura; edición de fecha/saldos y confirmación explícita.
- [x] Importación atómica, protección de dataset no vacío/lote duplicado/cambios concurrentes.
- [x] Apertura personal sin flujo, historia compartida, MSI histórico y devoluciones históricas sin doble conteo.
- [x] Metadatos, desconocidos, persistencia y respaldo compatibles.
- [x] Pruebas automáticas de invariantes y rollback; ver TEST_RESULTS.md.
- [ ] Aceptación manual completa en perfil desechable/iPhone según FINANCIAL_IMPORT_SPEC.md.
