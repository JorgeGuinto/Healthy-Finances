# Milestone M4 — Budgets, Savings Goals, Financial Analytics and Dashboard

Continue developing the existing personal finance PWA by implementing Milestone M4.

## 0. Preparation and existing implementation review

Before implementing anything:

- Read all existing project specifications, including AGENTS.md, PRODUCT_SPEC.md, BUSINESS_RULES.md, DATA_MODEL.md, UI_UX_SPEC.md, ARCHITECTURE.md, ROADMAP.md and TEST_CASES.md.
- Inspect the actual implementation of M0, M1, M2 and M3.
- Verify that previous milestones are complete and identify any outstanding bugs or inconsistencies.
- Run existing tests, lint, type checking and production build.
- Preserve the existing architecture, data, UI conventions and financial ledger.
- Implement safe database migrations whenever required.
- Do not replace working functionality unnecessarily.

All monetary calculations must continue using integer minor units.

## 1. Monthly budgets

Implement a complete monthly budgeting module.

Users must be able to:

- Create, edit, archive and delete budget definitions.
- Assign budgets to categories, subcategories or explicitly defined groups of categories and subcategories.
- Set monthly spending limits.
- Create reusable monthly budget templates.
- Apply a template to a specific month.
- Copy budgets from a previous month.
- Modify a specific month without modifying historical budgets.
- Navigate between historical, current and future budget periods.
- View monthly spending, remaining budget, percentage consumed and overspending.
- View optional informational biweekly references.

Budget status indicators:

- Normal: below 80%.
- Warning: from 80% to below 100%.
- Fully consumed: exactly 100%.
- Overspent: above 100%.

Prevent double counting when parent categories, subcategories and custom budget groups overlap. Define and document the aggregation rules.

Support budgets that combine multiple spending categories, such as:

- Social outings and celebrations.
- Video games and collectibles.
- Additional health and fitness expenses.
- Additional pet and transportation expenses.

Recurring expenses and discretionary budgets must be distinguishable so that recurring commitments are not counted twice in the overall financial plan.

Do not implement automatic budget rollover unless explicitly enabled in a future milestone.

## 2. Budget accounting rules

Budget consumption must be derived from existing financial records, not manually maintained counters.

- Regular expenses consume the appropriate budget.
- Credit card purchases consume budgets according to the applicable expense recognition rules.
- Credit card payments must not consume expense budgets.
- Account transfers must not consume expense budgets.
- Opening balances and balance reconciliation adjustments must not be treated as ordinary spending.
- Personal loan principal movements must not be treated as ordinary expenses or income.
- Shared expenses must consume only the user's personal portion.
- Reimbursements settling receivables must not create ordinary income.
- Pending merchant refunds must not reduce actual spending until confirmed.
- Confirmed merchant refunds must adjust the corresponding expense analysis according to documented accounting-period rules.
- Installment purchases must consume the monthly budget using their scheduled monthly allocation, while the complete outstanding liability remains visible in the balance sheet.

Ensure that monthly installment allocations and underlying credit card transactions are never counted twice.

Document how refunds, reimbursements and installment allocations affect historical periods.

## 3. Income and monthly financial planning

Implement configurable expected income sources.

Support:

- Name and description.
- Expected net amount.
- Weekly, biweekly, semimonthly, monthly and custom frequencies.
- Optional expected payment dates.
- Active and inactive states.
- Optional destination account.

Expected income is planning information only.

Actual income must continue to be registered through the financial ledger.

Provide a monthly financial plan showing:

- Expected income.
- Actual income received.
- Expected recurring commitments.
- Discretionary budget allocations.
- Monthly savings target.
- Unallocated planning margin.
- Actual spending.
- Upcoming debt payments.

Clearly distinguish spending from cash-flow obligations.

Credit card payments may affect cash availability but must not be counted as additional expenses in the financial plan.

Do not automatically distribute salary or generate fictitious transfers.

## 4. Savings goals

Implement two distinct types of savings goals.

### A. Periodic savings targets

Examples:

- Save a specified amount every month.
- Save a specified percentage of monthly income.

Display:

- Target amount.
- Actual qualifying savings.
- Remaining amount.
- Completion percentage.
- Optional informational semimonthly targets.
- Historical monthly completion.

Define explicit rules for what qualifies as savings.

Do not treat every transfer between accounts as savings. Support designated savings contributions, withdrawals and reversals without double counting internal transfers.

### B. Balance-based savings goals

Examples:

- Emergency fund.
- Travel.
- Retirement.
- Business or entrepreneurship.
- Major purchases.

Support:

- Name.
- Optional description.
- Target amount.
- Optional target date.
- Priority.
- Optional linked account or subaccount.
- Optional manually allocated amount.
- Active, paused, completed and archived states.
- Contribution and withdrawal history.
- Progress percentage.
- Remaining amount.

When linked to an account, goal progress must use the designated account balance or explicit allocation.

Prevent the same account balance from being counted multiple times across different goals.

Goals and earmarked funds must not create additional financial assets.

Moving money between savings accounts must not artificially increase total savings or net worth.

Do not automatically transfer money to goals.

## 5. Financial analytics

Implement an analytics section with selectable date ranges and monthly navigation.

Include:

- Total income.
- Total personal spending.
- Net income minus expenses.
- Actual savings contributions.
- Savings rate.
- Spending by category and subcategory.
- Spending by merchant.
- Spending by account or payment method.
- Recurring versus discretionary expenses.
- Personal versus recoverable portions of shared expenses.
- Pending and confirmed merchant refunds.
- Monthly installment allocations.
- Budget versus actual spending.
- Comparison with previous months.

Support filtering by account, category, subcategory, merchant and date range.

Provide optional filters for expense nature and recurrence classification where available.

Transactions without categories must remain visible under an uncategorized group.

Clearly distinguish calendar-month analytics from credit card statement periods.

Historical records imported for informational purposes must remain distinguishable from transactions that affect current account balances.

## 6. Net worth and financial position

Implement a financial position view showing:

- Liquid assets.
- Confirmed personal receivables.
- Personal payables.
- Credit card liabilities.
- Other supported liabilities.
- Net worth.
- Liquid assets minus outstanding liabilities.
- Potential recoveries displayed separately.

Pending or uncertain merchant refunds must not be treated as available cash.

Credit limits and available credit must not be considered assets.

Savings goals must not duplicate the value of their underlying accounts.

Implement dated net worth snapshots or a reliable historical reconstruction mechanism.

Do not fabricate historical balances for dates before the application's available financial records.

Display historical data coverage and reconciliation status.

## 7. Dashboard improvements

Extend the existing dashboard to display:

- Current net worth.
- Total liquid assets.
- Total credit card debt.
- Upcoming payments.
- Expected and received monthly income.
- Monthly spending.
- Budget consumption.
- Monthly savings target and progress.
- Savings goals.
- Pending receivables and merchant refunds.
- Important financial warnings.

Prioritize readability and mobile usability.

Allow users to navigate directly from dashboard summaries to the corresponding detailed module.

Clearly distinguish actual, expected, committed and potential amounts.

Do not present expected income, available credit or pending reimbursements as available cash.

## 8. UI and UX

Maintain the existing Spanish-language UI and visual design.

Suggested sections:

- Inicio
- Presupuestos
- Objetivos de ahorro
- Análisis
- Patrimonio
- Plan mensual

Include:

- Responsive charts.
- Accessible chart legends and numerical alternatives.
- Empty states.
- Loading states where applicable.
- Validation and error messages.
- Month and date-range selectors.
- Consistent MXN formatting.
- Clear distinction between actual and projected values.
- Warning indicators for overspent budgets.

Optimize for both iPhone PWA and desktop browser usage.

## 9. Data persistence and privacy

Extend the existing database and backup system.

Ensure that:

- Budgets persist after reload.
- Budget templates and historical periods are preserved.
- Savings goals and account links persist.
- Expected income sources persist.
- Historical net worth data persists.
- Backup and restore support all new entities.
- Existing backups remain compatible through documented migrations.

Do not include real personal financial information in source code, tests, seed files or Git history.

Use synthetic financial data exclusively.

## 10. Automated tests

Add tests covering at least:

1. Monthly budget creation and editing.
2. Copying a previous month's budgets.
3. Historical budget preservation.
4. Category and subcategory aggregation.
5. Overlapping budget group prevention.
6. Budget warning thresholds.
7. Credit card payments excluded from spending.
8. Transfers excluded from spending.
9. Monthly installment budget allocation.
10. Shared expense personal portion calculation.
11. Reimbursement settlement without ordinary income.
12. Pending versus confirmed refunds.
13. Expected versus actual income.
14. Semimonthly income calculation.
15. Monthly savings target progress.
16. Savings contribution and withdrawal handling.
17. Account-linked goal progress.
18. Prevention of duplicate savings allocations.
19. Net worth calculation.
20. Credit card liability recognition.
21. Historical date-range analytics.
22. Uncategorized transaction handling.
23. Opening balance exclusion from income and spending.
24. Historical information-only transaction handling.
25. Backup and restore with M4 entities.
26. Migration from existing M3 data.

Run all previous regression tests as well.

## 11. Out of scope

Do not implement:

- Multi-device synchronization.
- Bank API integrations.
- Automatic bank statement imports.
- Automatic interest accrual.
- Automatic salary distribution.
- Investment management.
- Advanced long-term financial projections.
- Importing the user's real financial initialization dataset.

These will be addressed separately.

## 12. Deliverables

At completion:

- Update relevant specifications and README.
- Document all new financial calculation rules.
- Document database migrations.
- Provide a summary of implemented features.
- List known limitations and unresolved decisions.
- Provide automated test results.
- Confirm lint, type checking and production build results.
- Provide a manual acceptance checklist.
- Update milestone status in ROADMAP.md.

Implement M4 completely while preserving all previously implemented functionality.