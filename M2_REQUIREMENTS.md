# Continue development — Milestone M2: Credit Card Management

The initial prototype implementing M0 and M1 is now available.

Continue developing the existing application. Do not recreate the project from scratch or unnecessarily replace existing functionality, architecture, navigation, or visual design.

## 1. Review existing implementation

Before making changes:

- Read AGENTS.md and all existing specification documents again.
- Inspect the current implementation and database schema.
- Review the implementation status of M0 and M1.
- Run existing tests, linting, and production build.
- Identify missing foundational functionality or financial integrity issues.
- Preserve existing user data through versioned database migrations.

Proceed with M2 as defined in ROADMAP.md, incorporating the following additional requirements.

## 2. Credit card management

Implement a dedicated credit card module.

Users must be able to create, edit, configure, reconcile, temporarily block, cancel, and archive credit cards.

Credit card configuration must support:

- Financial institution.
- Custom card name.
- Optional last four digits.
- Custom color.
- Credit limit.
- Statement closing day.
- Payment due day.
- Actual statement closing date and due date overrides.
- Optional annual interest rate.
- Card status.
- Initial balance.
- Initialization date.

Support multiple cards from the same financial institution.

Never require full card numbers, CVV, banking credentials, or other sensitive banking identifiers.

Blocked, cancelled, and archived cards must retain their financial history and outstanding liabilities. They must not be available for new purchases unless their status permits it.

## 3. Credit card balance structure

A credit card cannot be represented by a single balance field.

The application must distinguish between:

- Credit limit.
- Total outstanding debt.
- Calculated available credit.
- Bank-reported available credit.
- Last statement balance.
- Original payment required to avoid interest.
- Payments applied after the statement closing date.
- Remaining statement payment.
- Unbilled current-period balance.
- Future unbilled installments.
- Pending transactions or authorizations, when manually provided.
- Credit balance in the user's favor.
- Last reconciliation date.
- Reconciliation status and discrepancies.

The historical statement balance must remain unchanged when payments are made.

The remaining statement payment must decrease as eligible payments are applied.

Do not automatically assume that a displayed historical statement balance is still unpaid.

Do not infer outstanding debt exclusively from credit limit minus available credit.

Bank-reported values and ledger-derived values must be distinguishable.

## 4. Existing credit card initialization

Users must be able to configure credit cards that already have outstanding debt.

Provide an initialization workflow allowing users to enter:

- Outstanding billed debt.
- Outstanding unbilled purchases.
- Future installment balances.
- Last statement information.
- Payments already made.
- Existing installment plans.
- Bank-reported available credit.

Show a reconciliation summary before confirming initialization.

Opening balances must not be classified as new income or expenses.

Do not duplicate liabilities when existing installment plans are added to an opening balance.

Allow incomplete information to remain explicitly unverified rather than inventing values.

## 5. Regular credit card purchases

Extend the existing quick transaction registration workflow.

When registering an expense, users must be able to select an active credit card as the payment method.

Support:

- Amount.
- Transaction date.
- Optional posting date.
- Category.
- Optional subcategory.
- Optional merchant.
- Optional description.
- Optional expense nature.

A credit card purchase must:

- Increase the card liability.
- Register the corresponding expense.
- Leave bank account balances unchanged.
- Update dashboard totals.
- Update the appropriate billing period.

Transaction dates and statement posting dates must be handled independently.

## 6. Credit card payments

Implement a dedicated credit card payment workflow.

Users must select:

- Source bank account.
- Destination credit card.
- Payment amount.
- Payment date.
- Optional description.
- Payment status.

Support partial payments, full payments, and overpayments.

A confirmed credit card payment must:

- Decrease the source account balance.
- Decrease the credit card liability.
- Update the remaining statement payment when applicable.
- Increase calculated available credit.
- Not create a new expense.

Support pending payments without prematurely modifying confirmed balances.

Prevent duplicate payment application.

All related financial changes must be atomic.

## 7. Installment purchases — Meses Sin Intereses (MSI)

Implement interest-free installment purchases.

Users must be able to configure:

- Original purchase amount.
- Credit card.
- Purchase date.
- Number of installments.
- First billing period or payment date.
- Category and optional subcategory.
- Optional merchant and description.

Generate an installment schedule using integer cents.

The sum of all installments must equal the original purchase amount exactly.

Handle rounding differences deterministically.

The entire purchase amount must increase the card liability immediately.

For monthly spending analysis, allocate the expense across its installment months.

Do not increase the card liability again when an installment becomes billed.

Keep these concepts separate:

- Scheduled installment.
- Billed installment.
- Paid installment.

Do not mark an installment as paid merely because its billing period has arrived.

Support initialization of existing installment plans, including:

- Original amount.
- Total number of installments.
- Installments already billed.
- Installments already paid, if known.
- Current billed installment.
- Remaining unbilled balance.
- Next billing date.

Allow the user to correct installment schedules during reconciliation.

## 8. Statement management

Implement historical credit card statement snapshots.

Users must be able to manually register a statement containing:

- Statement period.
- Closing date.
- Payment due date.
- Statement balance.
- Minimum payment.
- Payment required to avoid interest.
- Regular purchases.
- Billed installments.
- Future installment balance.
- Interest charges.
- Fees and taxes.
- Payments and refunds.

Statements must preserve historical values.

Creating a statement must not duplicate expenses or liabilities already recorded in the ledger.

Support discrepancies between calculated and bank-reported values.

Allow manual reconciliation without silently overwriting historical transactions.

## 9. Refunds and adjustments

Support:

- Full purchase refunds.
- Partial refunds.
- Credit card balance adjustments.
- Interest charges.
- Bank fees.
- Cashback or bank rewards.

Link refunds to original purchases when possible.

Distinguish refunds, cashback, payments, and reconciliation adjustments.

Do not classify every credit card credit as income.

Preserve an audit trail.

## 10. User interface

Maintain the existing design system and mobile-first approach.

Add:

- Credit card overview screen.
- Credit card detail screen.
- Create/edit card workflow.
- Opening balance and reconciliation workflow.
- Register payment workflow.
- Installment purchase workflow.
- Active installment plans.
- Statement history.
- Upcoming payments calendar.
- Credit utilization indicators.

Integrate credit cards into the existing quick transaction form.

Update the dashboard to include:

- Total assets.
- Total credit card debt.
- Net worth.
- Upcoming statement payments.
- Credit utilization.
- Future installment obligations.

Clearly distinguish confirmed, pending, estimated, and historical values.

Use Spanish for all user-facing text and MXN formatting.

Do not redesign unrelated screens unless necessary for integration.

## 11. Financial correctness

Continue using the canonical financial ledger established in M1.

Requirements:

- Integer cents for all monetary calculations.
- Atomic financial operations.
- No duplicated liabilities.
- No duplicated expenses.
- No duplicated payments.
- No floating-point money calculations.
- No silent reconciliation adjustments.
- Preserve transaction history.
- Derive calculated balances from canonical financial records.
- Keep business logic independent from UI components.
- Preserve existing data through migrations.

Ensure that monthly installment expense allocation and actual cash flow are treated as different financial perspectives.

## 12. Testing

Use synthetic financial data only.

Implement automated tests covering at least:

1. Credit card creation.
2. Opening balance initialization.
3. Regular credit card purchase.
4. Full statement payment.
5. Partial statement payment.
6. Pending payment confirmation.
7. Duplicate payment prevention.
8. Overpayment and positive credit balance.
9. Purchase refund.
10. Installment purchase creation.
11. Installment rounding.
12. Existing partially completed installment plan.
13. Installment billing without increasing debt again.
14. Statement creation without duplicating expenses.
15. Historical statement preservation after payment.
16. Reconciliation discrepancy detection.
17. Blocked card behavior.
18. Dashboard net worth calculations.
19. Backup and restore of credit card data.
20. Database migration preserving existing M1 data.

Use a synthetic test scenario where:

- Credit limit is 30,000 MXN.
- Remaining statement payment is 6,000 MXN.
- Unbilled current-period balance is 2,500 MXN.
- Future unbilled installments total 500 MXN.
- Total outstanding debt is 9,000 MXN.
- Calculated available credit is 21,000 MXN.

After a confirmed payment of 6,000 MXN:

- Total outstanding debt must be 3,000 MXN.
- Remaining statement payment must be zero.
- Available credit must be 27,000 MXN.
- The historical statement balance must remain unchanged.
- The source bank account must decrease by 6,000 MXN.
- No additional expense must be created.

Also test cases where bank-reported available credit differs from the calculated amount.

## 13. Scope restrictions

Do not implement M3 or later milestones yet.

Do not implement:

- Cloud synchronization.
- Banking API connections.
- Automatic PDF statement imports.
- Automatic payroll distribution.
- Advanced financial projections.
- Automatic savings yield calculations.

Do not use real personal financial information in source code, seed data, test fixtures, or public repositories.

## 14. Deliverables

Complete M2 and verify that M0 and M1 remain functional.

At the end, provide:

- Implementation summary.
- Updated project structure.
- Database schema and migration changes.
- Completed functionality.
- Automated test results.
- Build and lint results.
- Manual testing instructions.
- Known limitations.
- Architectural decisions.
- Recommended next steps.

Update the implementation checklist and relevant specification documents to reflect approved requirements.

Do not claim that a feature is complete unless it has been implemented and verified.

Begin M2.