# Implement Milestone M3 — Recurring Obligations, Personal Debts and Recoveries

Review all existing project specifications, AGENTS.md, the current implementation, and the completed M0, M1 and M2 milestones.

Do not recreate the application. Extend the existing architecture, preserve existing user data, and maintain backward compatibility through explicit database migrations.

Before implementation, run the existing tests, lint checks and production build. Identify and resolve any blocking regressions.

## 1. Recurring expenses and obligations

Implement a recurring obligations module supporting:

- Create, edit, pause, resume and archive obligations.
- Name, category, optional subcategory and description.
- Fixed or estimated variable amount.
- Weekly, biweekly, monthly, quarterly, semiannual, annual and custom frequencies.
- Start date, next expected payment date and optional end date.
- Default payment source: cash, bank account or credit card.
- Upcoming, due, overdue, paid and skipped occurrences.
- Payment history.
- Optional reminders within the application.

Recurring rules must generate expected occurrences, not actual financial transactions.

Require explicit confirmation before recording a payment. Allow the user to modify the actual amount, date and payment source during confirmation.

Prevent duplicate occurrences and duplicate payments. Allow existing transactions to be linked to an occurrence instead of creating a second transaction.

## 2. Personal receivables and payables

Implement management of money owed by and to other people.

Support:

- Person or contact name.
- Unknown or unidentified counterparty.
- Receivable or payable type.
- Original amount, outstanding amount and creation date.
- Optional due date, description and notes.
- Partial and full repayments.
- Repayment history.
- Open, partially settled, settled and canceled states.
- Optional links to existing financial transactions.

Distinguish actual loans from shared expenses and purchases made on behalf of another person.

Loan principal and principal repayments must not be incorrectly recognized as ordinary income or expenses.

## 3. Shared expenses and purchases on behalf of others

Extend expense registration to support optional expense splitting.

For a shared expense, allow the user to specify:

- Total transaction amount.
- Personal expense portion.
- Recoverable portion.
- One or multiple counterparties.
- Fixed amounts or percentage-based splits.

The sum of personal and recoverable portions must equal the original transaction amount.

A shared credit card purchase must increase the card liability by the full purchase amount, while only the personal portion is recognized as personal spending.

The recoverable portion must create a linked receivable atomically.

Support converting an existing expense into a shared expense without duplicating the original transaction or card liability.

Receiving a reimbursement must settle the corresponding receivable and increase the receiving account balance without being treated as ordinary income.

## 4. Pending merchant refunds

Implement a separate merchant refund tracking workflow.

Support:

- Link to the original purchase.
- Merchant and expected refund amount.
- Destination account or credit card.
- Request date and optional expected resolution date.
- Notes and status history.
- Partial refunds.

Statuses:

- Planned
- Requested
- Approved
- Received
- Rejected
- Canceled

Pending refunds must not reduce actual credit card debt or increase confirmed account balances.

Only a confirmed received refund may create or link to an actual financial refund transaction.

Reuse M2 refund accounting functionality. Do not duplicate refund business logic.

Prevent refunds exceeding the refundable amount of the original transaction unless an explicitly documented adjustment is made.

## 5. User interface

Maintain the existing mobile-first design and Spanish interface.

Add the following sections:

- Gastos recurrentes
- Próximos pagos
- Dinero por recuperar
- Personas que me deben
- Personas a las que debo
- Devoluciones pendientes

Provide summary cards, detail views, creation and editing forms, transaction history, filters and empty states.

Integrate upcoming obligations and confirmed receivables/payables into the dashboard.

Show potential merchant refunds separately from confirmed receivables and available money.

Do not double-count recurring credit card expenses and credit card statement payments when displaying projected cash outflows.

## 6. Financial integrity

- Continue using integer cents for monetary amounts.
- Preserve atomic ledger operations.
- Maintain transaction history and auditability.
- Never silently modify existing balances.
- Prevent duplicate transactions and settlements.
- Keep confirmed financial data separate from estimates and pending events.
- Update backup, restore and export functionality for all new entities.
- Maintain separation between domain logic, persistence and UI.

## 7. Required automated tests

Include at least the following scenarios:

1. Create a monthly recurring expense.
2. Generate expected occurrences without changing balances.
3. Confirm a recurring payment.
4. Prevent duplicate confirmation.
5. Link an existing transaction to a recurring occurrence.
6. Register a shared credit card purchase of MXN 600, with MXN 300 personal spending and MXN 300 receivable.
7. Verify that credit card debt increases by MXN 600.
8. Receive a partial reimbursement of MXN 100.
9. Receive the remaining reimbursement and close the receivable.
10. Register a receivable with an unidentified counterparty.
11. Register a personal loan and its repayment without recognizing principal as ordinary income or expense.
12. Register and settle a personal payable.
13. Create a pending merchant refund of MXN 450.
14. Verify that a pending refund does not modify confirmed balances.
15. Confirm the refund and verify the correct ledger adjustment.
16. Prevent duplicate refund confirmation.
17. Verify backup and restore of all M3 entities.
18. Verify migration from existing M2 data.
19. Run all previous milestone regression tests.

Use synthetic financial data only. Do not include real personal financial information in source code, fixtures or repository commits.

## 8. Scope restrictions

Do not implement M4 budgets or savings goals yet.

Do not implement automatic payroll allocation, banking integrations, cloud synchronization, advanced financial projections or automatic PDF statement imports.

## 9. Deliverables

After completing M3, provide:

- Implementation summary.
- Updated data model and migrations.
- New routes and UI components.
- Accounting rules and important decisions.
- Automated test results.
- Lint and production build results.
- Manual acceptance testing instructions.
- Known limitations.
- Updated project documentation.

Do not proceed to M4 until M3 has been reviewed and accepted.