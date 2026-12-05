# Required tests (synthetic MXN data)

## M4 vigente — 2026-12-04

M4: 38 pruebas en src/tests/planning.test.ts cubren los 26 casos aprobados en M4_REQUIREMENTS.md y bordes adicionales. Total con M0–M3: 132. Incluyen migración genuina desde IndexedDB v3, round trip de las siete tablas, rollback inyectado, reversión de reserva, devoluciones MSI sin duplicación y rechazo de referencias archivadas corruptas. Aceptación manual en M4_DELIVERY.md.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.

## Historial M3 — 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 se completó posteriormente; véase la nota vigente.

M2 evidence: 62 automated tests in `src/tests/finance.test.ts` and `src/tests/cards.test.ts`. Expanded card cases include versioned dates, payment allocation/overpayment, pending confirmation, existing MSI, full paid-purchase refunds, v1 migration and atomic backup restore. See TEST_RESULTS.md for actual results and M2_DELIVERY.md for the browser acceptance scenario. Requirements for later milestones below are not claimed implemented.
1. Open asset 10000 and card liability 2000: net worth 8000, no income/expense. Unknown account flagged partial.
2. Cash expense 500: asset -500, expense +500. Credit expense 500: debt +500, assets unchanged. Payment 500: debt and asset -500, no new expense. Transfer 1000: net worth unchanged.
3. MSI 12000/6: debt +12000 immediately, six allocations 2000, no additional postings when billed. 399.99/4 => 100,100,100,99.99. Mid-plan opening debt not duplicated. Last billed installment not assumed paid. Early payoff/refund adjusts schedule explicitly.
4. Statement required 1000, qualifying payment 400 => remaining 600; later 600 => 0; unrelated charge does not increase prior statement due. Reported available discrepancy flagged, debt unchanged. Credit balance handled.
5. Reconcile expected 1000 to observed 1003.10 => adjustment +3.10, no ordinary income. Interest manually posted 10 => income +10. Negative delta works.
6. Loan granted 1000, repayment 400 => receivable 600, net worth unchanged; loan received and partial repayment mirror; reject excess repayment.
7. Recurring expense confirm twice => one entry; skip => none; link existing => no duplicate; Jan 31 monthly occurrence clamps February then restores March 31.
8. Budget 1000, allocated expense 800 => 80% warning; 1100 => exceeded 100. MSI uses monthly allocation; card payment excluded. Refund reduces appropriate expense allocation.
9. Goal linked to account 5000/10000 => 50%; transfer 1000 into linked account => 60%; no double count or overlapping earmarks.
10. Every journal balanced; failure midway rolls back all related writes; duplicate idempotency key rejected; edit/reversal preserves totals and audit. Archive referenced account safely.
11. Backup round trip restores all balances/schedules; invalid or unbalanced backup rejected without mutation. Reload persists; offline shell loads after initial visit. Demo data never contaminates real profile.
12. Calendar month boundaries use Mexico City local date; amount parsing rejects invalid/unsafe values; 0.10+0.20 exactly 0.30. Mobile navigation, optional notes/nature, keyboard accessibility, static hosting path and production build.

