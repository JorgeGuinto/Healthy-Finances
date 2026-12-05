# Milestone M4.5 — Lightweight Financial Initialization Import

Implement a lightweight JSON initialization importer for the existing personal finance PWA.

This is an advanced utility primarily intended for initial financial data migration, not the main onboarding experience for regular users.

Prioritize simplicity, correctness, code reuse and minimal implementation scope. Avoid unnecessary abstractions and refactoring.

## 1. Preparation

- Review the existing project specifications and implementation of M0 through M4.
- Reuse existing repositories, financial services, validation, database transactions and UI components.
- Preserve all existing functionality and data.
- Continue using integer minor units for monetary calculations.
- Do not introduce a separate financial ledger.

## 2. Canonical initialization format

Define a single versioned JSON initialization format compatible with the application's existing data model.

Support:

- Financial institutions.
- Bank accounts, cash accounts and savings subaccounts.
- Opening balances.
- Credit cards and statement snapshots.
- Historical transactions.
- Existing installment plans.
- Personal receivables and payables.
- Pending merchant refunds.
- Recurring expense definitions.
- Expected income sources.
- Categories and subcategories.
- Monthly budgets.
- Savings targets and goals.

Reuse existing entity structures and enumerations wherever possible.

Support stable identifiers, entity references, optional fields and unknown values.

Preserve optional annual interest rates and account purposes as metadata.

Do not implement automatic interest accrual.

Do not build adapters for external JSON formats. An external process will transform the user's financial data into the canonical format.

## 3. Simple import interface

Add an advanced option under Settings:

"Importar datos financieros"

Implement a simple three-step process:

### Step 1 — Select and validate

- Select a local JSON file.
- Validate schema version, required fields, monetary values, identifiers and entity references.
- Display validation errors and warnings.
- Reject invalid files without modifying the database.

### Step 2 — Preview and reconcile

Display:

- Entity counts.
- Bank account balances.
- Credit card debts.
- Personal receivables and payables.
- Pending merchant refunds.
- Monthly income.
- Recurring expenses.
- Budget allocations.
- Savings targets.
- Calculated financial position.

Allow the user to confirm the initialization date and adjust opening balances before importing.

Display unresolved discrepancies and require explicit confirmation.

### Step 3 — Import

- Require user confirmation.
- Import all records atomically.
- Roll back the entire operation if any critical step fails.
- Display a success or failure summary.
- Recalculate actual financial totals using existing financial services.

Keep the interface simple and consistent with the existing Spanish-language UI.

## 4. Critical accounting rules

Historical transactions already reflected in opening balances must not modify those balances again.

Distinguish between:

- Historical information-only transactions.
- Opening balance entries.
- Normal balance-affecting transactions.

Historical transactions must remain available for historical analytics without duplicating current balances or liabilities.

Additional rules:

- Opening balances must not count as ordinary income, expenses or monthly savings contributions.
- Credit card debt must be initialized exactly once.
- Existing installment principal already included in credit card debt must not be added again.
- Historical installment allocations and future schedules must remain available for analytics and budgets without duplication.
- Shared expenses must preserve personal and recoverable portions.
- Imported receivables must not be recreated from their associated historical expenses.
- Pending merchant refunds must not increase available cash.
- Recurring expense definitions must not generate historical payments.
- Expected income must not generate salary deposits.
- Savings goals must not duplicate underlying account balances.
- Parent account totals must not duplicate subaccount balances.
- Unknown amounts must not silently become zero.
- Preserve uncertainty and incomplete financial information.
- Transactions after the initialization date must not silently become information-only records.

Reuse existing accounting rules from M0 through M4.

## 5. Import restrictions and privacy

For this milestone, support initialization into an empty financial dataset only.

Default categories and application configuration may already exist.

If financial records already exist:

- Block the initialization.
- Explain that the user must first export a backup and use the existing reset functionality, if available.
- Never automatically delete or overwrite existing financial records.

Prevent duplicate imports using import batch tracking and stable identifiers.

All processing must occur locally.

Do not upload financial information to external services.

Use synthetic data exclusively for development and tests.

Never commit real financial information to Git or include it in deployment artifacts.

## 6. Required deliverables

Provide the following three files:

1. `INITIALIZATION_SCHEMA.json`

A machine-readable JSON Schema describing the exact supported initialization format.

2. `initialization-example.json`

A complete synthetic example containing every supported entity type and valid relationships.

3. `FINANCIAL_IMPORT_SPEC.md`

Concise documentation covering:

- Required and optional fields.
- Supported enumeration values.
- Monetary and date formats.
- Entity relationships.
- Historical transaction behavior.
- Opening balance behavior.
- Installment initialization.
- Import restrictions.
- Validation and reconciliation rules.

These files must provide enough information for an external assistant to prepare a valid initialization JSON without inspecting the application source code.

## 7. Essential tests

Add focused automated tests covering:

- Valid and invalid JSON imports.
- Invalid entity references.
- Preview without database mutations.
- Correct opening balances.
- Historical transactions without duplicate balance changes.
- Credit card and installment liability reconciliation.
- Receivables and pending refunds.
- Recurring expenses without fictitious transactions.
- Budgets and savings targets.
- Duplicate import prevention.
- Rejection of initialization into a non-empty financial dataset.
- Atomic rollback on failure.
- Persistence and backup compatibility.

Run existing regression tests, lint, type checking and production build.

## 8. Out of scope

Do not implement:

- External audit format adapters.
- Advanced import wizards.
- Database merging.
- Complex conflict resolution.
- PDF, Excel or CSV imports.
- User onboarding.
- Cloud synchronization.
- Bank integrations.
- Automatic interest accrual.
- Advanced projections.
- Final production deployment.

## 9. Completion

Update README and ROADMAP.md.

Provide a concise completion report containing:

- Implemented functionality.
- Paths to the three required deliverable files.
- Test results.
- Known limitations.
- A short manual acceptance checklist.

Implement the smallest reliable solution that satisfies these requirements. Avoid unrelated changes, unnecessary dependencies and excessive documentation.