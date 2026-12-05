# Architecture

## M4 vigente — 2026-12-04

M4 conserva dominio puro y UnitOfWork atómico. reporting.ts centraliza gasto asignado, filtros y devoluciones; planning.ts calcula presupuestos, ahorro y posición histórica; planningValidation.ts valida el grafo; PlanningService coordina escrituras. Dexie v4/backup 4. Screens de planeación y análisis se cargan diferidas; sin adaptador remoto. Riesgo vigente: transacción del grafo completo y chunk principal >500 kB.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.

## Historial M3 — 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 se completó posteriormente; véase la nota vigente.

M2 delivery: schema v2 upgrades the original databases in place; strict backup format v2 supports normalization of v1. Card operations use the existing atomic UnitOfWork and pure domain validation. Cards and analysis are lazy UI modules. Concrete implementation and performance tradeoffs are documented in M2_DELIVERY.md; no remote adapter has been connected.
React + TypeScript strict + Vite + Tailwind + Dexie/IndexedDB + Recharts + Lucide + Vitest. Choose compatible stable dependencies and lock versions. PWA manifest, icons, service worker with offline app shell and safe update prompt. GitHub Pages base path configurable; hash routing or equivalent static-host-safe routing. No backend in MVP.
Suggested src/: domain/{models,money,ledger,rules}, application/{services,ports,useCases}, infrastructure/{dexie,repositories,backup}, features/{dashboard,accounts,cards,transactions,recurring,loans,budgets,goals,analysis,settings}, shared/{ui,formatting}, tests/. Domain has no browser/React dependencies. Use cases own validation and atomic unit-of-work. Read models derived from ledger and metadata; React never writes database directly. All multi-table changes use Dexie transactions. Idempotency and unique constraints prevent duplicate submissions.
Money: parse localized input explicitly, store integer cents, validate safe ranges, deterministic rounding; no floating-point financial sums. Dates: local calendar date independent of UTC timestamp. Recurrence month-end clamps to last day, retains original anchor. Provide typed errors and user-friendly messages.
Backup: versioned JSON including all tables, export on demand, validate schema/references/balanced entries before import, preview counts, explicit replace confirmation and atomic restore. CSV export for reporting, not full restore. Warn local browser storage may be erased; persistent storage request best-effort. Demo data isolated from real data. No analytics or sensitive logs. Local data is not inherently encrypted; advise device security, protect exported backups. Do not claim app-level security beyond implementation.
Future Supabase: PostgreSQL, auth, RLS on every user-owned table, server-side atomic ledger RPC, idempotency, revision conflicts and migration plan; no service role keys in browser. Do not implement now. GitHub Pages hosts code only, never private financial data. Document HTTPS deployment and offline limitations.

