# Product specification

## M4 vigente — 2026-12-04

M0–M4 implementados. M2_REQUIREMENTS.md, M3_REQUIREMENTS.md y M4_REQUIREMENTS.md son las ampliaciones aprobadas. M4 agrega Presupuestos, Objetivos de ahorro, Plan mensual, Análisis y Patrimonio; entrega y decisiones en M4_DELIVERY.md. M5 y futuras integraciones permanecen fuera de esta entrega.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.
Working name: Finanzas (temporary). Single user, Spanish es-MX, MXN, timezone America/Mexico_City. Mobile-first responsive PWA also usable on desktop. Manual tracking; no real bank transfers.
## MVP
1. Dashboard: confirmed assets, liabilities, net worth, cash available, monthly allocated expenses/income, upcoming obligations, budget and goal progress. Incomplete onboarding must be visible; unknown is not zero.
2. Accounts: institution grouping, debit, savings, cash and individual cajitas; opening balance/date, history, transfers, manual reconciliation. Group totals derived from leaf accounts only. Optional rate metadata; manual interest entries initially.
3. Credit cards: limit, current confirmed debt, statement balance, minimum, payment to avoid interest, cutoff and actual due date, remaining amount due, future installments, reported available credit and discrepancy flags. Support partial payments, refunds, credit balances, physical/virtual aliases for same account. Statement snapshots editable with history; no automatic PDF import.
4. MSI: purchase once, full debt immediately, installment schedule, billed and paid status separately, category allocation by payment-due month. Existing plans can be initialized midstream without duplicating opening debt. Manual correction of dates and allocations.
5. Fixed expenses: recurrence templates, estimated or fixed amount, account, next due, category, confirmation and skip; calendar of obligations. No automatic posting in MVP.
6. Personal loans: contacts, direction, reason, original amount, remaining balance, optional due date, partial repayments and history. Multiple loans per contact.
7. Movements: fast entry, expense, income, transfer, card payment, loan issue/receipt/repayment, interest, refund, reconciliation. Search/filter by month/account/category. Edit or reverse with consistent derived totals.
8. Analysis: calendar month, categories/subcategories, optional nature, income, expenses, budget consumption, transaction drilldown. Separate actual cash flow from allocated expenses.
9. Budgets: monthly overall and optional category limits, reusable templates, 80%/100% in-app indicators; no double-counting parent/child limits. Goals: target, date optional, priority, monthly contribution plan, linked account or explicit allocation, progress and remaining amount. Plans do not move money.
10. Settings: categories, accounts, backup/export/import, currency display, optional demo data, reset with confirmation.
## Deferred
Automatic interest calculation (rate history, caps, taxes, compounding, estimate vs confirmed); advanced forecasts; Supabase authentication and multi-device sync; bank imports; investments and non-liquid assets. No payroll allocation automation.
## Acceptance
All MVP modules usable with manual entry, empty states and persistence after reload; usable on iPhone and desktop; no fictitious balances in real mode.

