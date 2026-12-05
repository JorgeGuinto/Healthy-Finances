# M2 — Implementation and acceptance notes

Implemented on 2026-12-03 against M2_REQUIREMENTS.md, preserving M0/M1 and the original specification text. This addendum documents concrete implementation choices; the full MVP still includes future milestones.

## Delivered vertical slices

- Spanish card overview/detail and configuration, reviewed opening balance, optional unknown components, physical/virtual aliases, status changes and reconciliation.
- Credit purchases with optional posting date, merchant, description and nature; MSI entry from both quick entry and card detail.
- Pending payments have no postings. Confirmation atomically creates the asset-to-liability journal and any explicit qualifying statement allocation. Partial/full payments and overpayments are supported; inactive cards retain debt and accept payments.
- Immutable statement versions preserve original snapshots. Remaining due uses explicit qualifying credits, never all refunds by assumption. Date corrections are versioned and cannot invalidate existing allocations or duplicate another current cutoff.
- Exact MSI schedules use integer cents and BigInt intermediates. Full purchase debt appears once; due-month allocations replace the original purchase in expense analysis. Billing changes metadata only. Paid amounts require explicit allocations.
- Existing plans describe debt already in opening balances. Their mapped opening-future amount remains fixed so billing cannot resurrect the same opening debt. Unknown schedules remain visibly incomplete.
- Refunds linked to MSI require a matching explicit schedule adjustment in the same transaction. Fully paid installments retain their historical payment allocations after a refund. Cashback is separate from expense refunds; interest, fees and taxes are expenses.
- Dashboard and analysis distinguish allocated spending from actual asset cash flow and card payments. Agenda shows remaining statement obligations. Reported available credit and pending authorizations remain separate from ledger-derived debt.

## Schema and architecture

Domain: `src/domain/cards.ts`, `cardValidation.ts`, `models.ts`, `ledger.ts`, `validation.ts`. Application: `src/application/cardService.ts`, `services.ts`, `migrations.ts`. Persistence: `src/infrastructure/dexie.ts`. UI: `src/features/cards/`, with integration in dashboard, analysis, transactions, accounts and settings. Tests: `src/tests/cards.test.ts` and existing `finance.test.ts`.

Dexie schema 2 adds `cards`, `statements`, `statementAllocations`, `cardPayments`, `plans`, `installments`, `installmentPayments`, `planRefunds`. Existing database names and ledger IDs are preserved. Legacy liability accounts receive card metadata without rewriting balances. Backup format 2 includes all tables; format 1 is normalized and fully validated before atomic restore. Record schemaVersion remains distinct from database and backup versions.

Statement allocations refer to a stable root ID across versions; validation checks eligibility against its current snapshot. Installment payment allocations describe which part of an existing payment paid a quota; they do not create a second journal or a second bank debit. Audit records retain prior metadata for corrections. All related writes use the existing UnitOfWork transaction across the complete profile graph.

## Explicit assumptions and limitations

- Financial institution remains an account label; there is no independent institution service. Rates are decimal strings for metadata only, with no rate arithmetic.
- The unbilled remainder is explicitly an estimate: current debt minus outstanding historical billed balance and future MSI. Incomplete input yields unknown, not invented zero.
- A bank-confirmed remaining-payment override is entered as a base before the allocations already recorded; the form labels that basis. Initial prior payments are non-posting only because they are already included in opening debt.
- Existing-plan allocations start on or after the account baseline. No historical reconstruction, bank import, automatic posting, automatic interest, cloud sync or real bank connection is introduced.
- Explicit refund schedule corrections can change allocated expenses in earlier months. Prior schedule data is retained in audit; reports represent the corrected schedule rather than a frozen historical report version.
- Full-graph validation/persistence favors correctness over performance for very large datasets. IndexedDB and JSON exports are not encrypted; regular backups remain necessary.
- No physical iPhone acceptance, full UI backup round trip, quota/eviction stress test or comprehensive accessibility audit is claimed.

## Reproducible manual scenario (demo only)

1. Open Más → Abrir demostración → Tarjetas de crédito. Create a synthetic card: limit 30,000; debt 9,000; billed 6,000; unbilled 2,500; future MSI 500.
2. Enter an initial statement closing before today's payment date: historical balance/required payment 6,000; explicit prior payments 0; a future due date. Review and confirm. Expect available 21,000 and remaining due 6,000.
3. Register a confirmed payment of 6,000 from a synthetic asset account and explicitly assign 6,000 to that statement. Expect debt 3,000, available 27,000, remaining due 0, historical required 6,000 unchanged. No new expense is created.
4. Reload and confirm those values persist. The settled statement should disappear from the pending-payment agenda.
5. Create a 399.99 purchase over four MSI installments. Review 100, 100, 100, 99.99. Confirm: debt rises by 399.99 once. Marking a quota billed must not increase debt again.
6. Test partial/pending payments, explicit installment payment allocation, linked refunds, corrections and backup restoration with disposable synthetic data. Return to personal mode and verify demo records do not appear.

Next: finish manual acceptance, then M3 when requested (recurring obligations and personal loans), followed by M4 and M5. Do not introduce cloud synchronization or payroll automation.
