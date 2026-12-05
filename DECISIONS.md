# Decisions and requirement review

## M4 vigente — 2026-12-04

M4: alcance y reglas aprobadas en M4_REQUIREMENTS.md; decisiones de implementación y supuestos detallados en M4_DELIVERY.md. Se mantienen perfiles/ledger y transacciones completas; backup/Dexie avanzan a v4. Las proyecciones sin ancla usan equivalentes mensuales sin prorratear meses parciales; reservas sin respaldo se muestran por prioridad; se preserva historial auditado y no se crean activos ficticios.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.

## Historial M3 — 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 se completó posteriormente; véase la nota vigente.

All eight source documents were read before implementation. No existing application or Git repository was present at M0. The M0/M1 notes below are historical; the M2 addendum supersedes their deferred-card statements.

## M2 addendum — 2026-12-03

M2_REQUIREMENTS.md extends the original roadmap scope. Credit cards are now implemented; the earlier M1 deferrals below are historical. See [M2_DELIVERY.md](M2_DELIVERY.md) for implemented entities, stable statement-root allocations, exact MSI/refund behavior, migration/backup versions and explicit assumptions. Unknown values remain unknown; unbilled amounts are labeled estimates. Statement dates support versioned correction with allocation validation. Manual device/restore acceptance remains outstanding; no cloud or real-bank integration was introduced.

## Scope and ambiguities (M0/M1 record)
- PRODUCT_SPEC acceptance describes the entire MVP, while ROADMAP explicitly scopes this session to M0/M1. M2–M5 modules are deferred and will not show invented balances or pretend functionality.
- M1 account setup exposes liquid asset accounts (debit, savings, cash and cajitas). The domain supports liability opening balances for the foundational invariant test, but card transactions/UI require M2 statement and allocation rules.
- An unconfirmed account has no opening entry and no usable balance. Confirming it establishes its baseline before any movements. Even a confirmed zero is an explicit opening journal. No pre-baseline or future-dated actual entries; plans are deferred.
- Notes, nature and reconciliation reason remain optional. Categories are required for categorized income/expense; seeded “Sin clasificar” provides an explicit fallback. No automatic payroll allocation.
- Individual institutions are labels on leaf accounts in M1; grouped totals are derived, with no group posting targets. A normalized Institution entity can be introduced by migration when richer institution metadata is needed.
- Historical reconstruction is deferred. A reconciliation locks earlier dates on that account; subsequently backdated operations at or before it are rejected so observed history is not silently invalidated. Later operations and reconciliations remain possible. Same-date new reconciliation is allowed and captures the current expected balance.
- M1 supports audited reversal, followed by a corrected entry, rather than destructive editing. Opening/reconciliation entries cannot be reversed directly. A reversal is dated today and keeps its original category; reports reflect that date. Reversals touching archived accounts require reactivation.
- No negative amount entry; spending may produce a negative asset balance (overdraft), visibly shown. Reconciliation's observed asset balance may be signed. Large aggregate values that exceed safe integer range are rejected atomically.
- M1 analysis is a basic category summary of posted expenses, labeled allocated expenses; no MSI exists yet. Cash flow separates external asset movement from internal transfers and opening/reconciliation equity.
- No rates are calculated in M1. Future rate arithmetic must use a decimal library; do not introduce floating-point arithmetic for rates or money.

## Architecture
- Pure domain functions use integer cents with BigInt intermediates and safe-integer guards. Formatting also avoids floating-point money conversion.
- Application services own validation, journal creation, referential integrity and audit events. React only calls services. An asynchronous UnitOfWork port permits a future adapter with the same atomic contract.
- Dexie schema v1 stores profiles, accounts, categories, journals, postings, reconciliations and audit events with UUIDs and UTC metadata. Writes use one read-write transaction across all tables; reads use a consistent read transaction. Future schema changes require a new Dexie version and tested upgrade.
- For this single-user local prototype a unit of work loads and validates the full profile graph before replacing changed state inside the transaction. This favors integrity and simple adapter semantics over large-ledger throughput; incremental persistence/index-based read models are a future optimization.
- Backups use a strict versioned JSON schema and graph validation before mutation and again at commit. Restore replaces the current database atomically after preview and explicit confirmation. Unknown versions, fields, dangling references, invalid dates/integers, unbalanced or semantically inconsistent journals are rejected.
- Demo and real data use different IndexedDB databases and profile IDs. Backup mode must match destination; demo cannot be restored into real mode.
- Hash routes and configurable VITE_BASE_PATH support static hosting. Offline app-shell caching contains code/assets only, never exports. Service-worker upgrades wait for explicit user action and advise saving forms.
- No cloud, banking integrations, analytics, external fonts or secrets. Local storage is not encrypted. No publication requested; local deliverable only.

## Open risks / decisions for later milestones
- Storage eviction/private browsing and device access remain risks. Request persistent storage best-effort, provide export, and never imply encryption.
- Single-device concurrency is serialized by IndexedDB; cloud revision/conflict semantics remain undefined until remote work is requested.
- M2 must specify refund allocation across closed months, statement correction relationships and existing-MSI schedule reconciliation in tested use cases.
- M4 must finalize whole-account versus earmark overlap rules and presentation of negative liquid balances.
- Mobile Safari install/offline/device acceptance requires an actual iPhone in M5. Automated emulation is not device testing.

