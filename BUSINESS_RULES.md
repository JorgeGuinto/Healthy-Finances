# Financial rules

## M4 vigente — 2026-12-04

M4: reglas completas en M4_DELIVERY.md, sección Reglas financieras y decisiones. Gasto asignado común desde ledger/calendario MSI; grupos disjuntos/global independiente; ahorro solo designado, reservas respaldadas y patrimonio por fecha. Devolución ordinaria en fecha confirmada, MSI según calendario corregido auditado. Esperado y potencial no son activos.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.

## Historial M3 — 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 se completó posteriormente; véase la nota vigente.

M2 clarification: explicit confirmed statement allocations follow the current version of a stable statement root; date corrections cannot invalidate existing allocations. MSI refund corrections preserve paid history and atomically change the allocation schedule. Monthly reports reflect the corrected schedule, including earlier months when explicitly edited. See M2_DELIVERY.md for the implemented opening/override assumptions and estimation limits.
## Ledger
Balanced journal entries with signed debit/credit postings in cents. Assets and expenses normally debit; liabilities, income and opening equity normally credit. Each entry sums to zero. Balances derive from postings; no independent editable balance caches as source of truth. Group accounts are not posting targets.
| Event | Debit | Credit |
|---|---|---|
| Expense cash | Expense category | Asset |
| Expense credit / MSI | Expense category | Card liability |
| Income | Asset | Income category |
| Transfer | Destination asset | Source asset |
| Card payment | Card liability | Asset |
| Interest received | Asset | Interest income |
| Loan granted | Receivable | Asset |
| Loan received | Asset | Payable |
| Repayment received | Asset | Receivable |
| Repayment made | Payable | Asset |
| Refund | Asset or card liability | Original expense |
Opening balances offset opening equity, not income/expense. Reconciliation posts signed delta to adjustment equity (excluded from ordinary spending/income); user may instead classify a known missing transaction. Keep expected, observed, date, reason and adjustment link. Never hide discrepancy. No automatic creation of income from unexplained adjustments.
## Dates and initialization
Calendar dates are local ISO YYYY-MM-DD; timestamps UTC. Distinguish transaction date, posting date, statement cutoff, due date. Opening balances are as-of dates per account; prefer common baseline; warn about mixed dates and incomplete accounts. Existing statement balances and MSI metadata are non-posting if already included in opening liability. No backdated transaction before opening without explicit historical reconstruction. Historical imports deferred.
## MSI and reports
Purchase creates full expense and debt in ledger once. Monthly user-facing expense report replaces that purchase's full expense with scheduled installment allocations in due-date months (default; configurable dates per statement). Label report as allocated expenses, not cash flow. Do not post installment as new expense/debt. Schedule in cents; remainder in last installment; sum exactly equals purchase. Existing plans: remaining allocations only from baseline onward, including unpaid billed installment if relevant; distinguish already billed vs future and avoid double counting. Paid status based on explicit payment allocation or user confirmation, never merely date. Refund/cancellation/early payoff requires explicit schedule adjustment and linked reversal/refund; no silent loss of history. Budget uses same allocation basis. Cash-flow report uses actual asset movements, separating transfers and financing from consumption.
## Cards
Statement is immutable snapshot with versioned corrections, not ledger entry. Remaining payment to avoid interest = original required amount minus qualifying confirmed payments/credits allocated to statement, floored at zero; manual bank-confirmed override with reason. Do not assume all refunds qualify. Store bank-reported available separately from derived estimate; flag differences, never infer debt solely from limit minus available. Upcoming payments use remaining due, not original billed amount. Card payments never expenses; interest/fees are expenses when incurred. Actual due dates override recurring day defaults.
## Recurrences and budgets
Templates create planned occurrences, not actual transactions. Confirm occurrence once with unique template/date key, link existing movement if already posted. Skip/reschedule supported. Monthly equivalent is estimate, separate from actual due dates. Budget remaining = limit minus allocated expenses net of applicable refunds. No double count of recurring items or installments. Overall budget independent of category limits. Optional nature and notes never required.
## Goals
Linked savings balance or explicit earmarked allocation; no overlapping allocation of same cents across goals. Earmarks do not change net worth. Goal contributions only recorded after real transfer or explicit allocation. Progress may exceed target. Distinguish available liquid balance from unearmarked cash; do not present budget remaining as bank balance.
## Integrity
Net worth = confirmed assets minus liabilities (receivables included separately, not liquid). Credit balance on card treated as asset in presentation. Unknown accounts make totals partial. Edits/reversals atomic with related schedules and links; prevent deleting referenced accounts (archive instead). No negative amount entry; direction explicit. Prevent overpayment of personal loans unless explicitly handled as separate transaction. Preserve audit history.

