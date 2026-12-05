# Logical data model

## M4 vigente — 2026-12-04

Esquema vigente: Dexie v4 y backup formato 4; acepta formatos 1/2/3. Entidades M4: Budget, BudgetTemplate, ExpectedIncome, SavingsTarget, SavingsGoal, SavingsEvent, HistoricalInfo. Migración aditiva, ledger e IDs preservados; índices únicos de meta por mes y evento por journal. Detalles y relaciones en M4_DELIVERY.md y src/domain/models.ts.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.

## Historial M3 — 2026-12-03

M3 implementado; migración Dexie v3 y backup formato 3 (compatibles con formatos 1/2). 94 pruebas, lint, typecheck y build. Véase [M3_DELIVERY.md](M3_DELIVERY.md) para funciones, contabilidad, archivos, evidencia de navegador, límites y aceptación manual. Las secciones anteriores M0–M2 se conservan como historial. M4 se completó posteriormente; véase la nota vigente.

M2 implementation mapping (2026-12-03): see M2_DELIVERY.md for the concrete Dexie v2 tables and migration. StatementAllocation uses a stable `statementRootId` across corrected versions. `CardPayment` records pending/confirmed/cancelled state separately from its optional journal; `PlanRefund` links a refund journal to its atomic schedule correction. Backup format 2 includes all eight added tables and accepts validated format-1 imports. Existing logical requirements below remain the target for later milestones.
Use UUID identifiers, schemaVersion, createdAt/updatedAt, revision where relevant. All monetary fields integer cents; all records scoped to local profile (future ownerId). IndexedDB indexes for account/date, journal/date, category, status and unique occurrence keys. Validate referential integrity in services; IndexedDB has no foreign keys.
| Entity | Key fields / relationships |
|---|---|
| Profile | id, locale, currency, timezone, onboarding status |
| Institution | id, name, color, icon |
| Account | id, institutionId?, parentId?, name, type (asset/liability/receivable/payable/income/expense/equity/group), subtype, openingDate?, archived, confirmed status |
| Card | accountId, limitCents, cutoffDay?, dueDay?, aliases, optional last4 |
| Statement | cardId, periodStart/end, dueDate, requiredCents, minimumCents, reportedDebtCents?, reportedAvailableCents?, futureMSICents?, version, supersedesId? |
| StatementAllocation | statementId, journalId, qualifyingCents, allocationType |
| Category | id, parentId?, direction, name, icon, defaultNature?, ledgerAccountId, archived |
| JournalEntry | id, kind, effectiveDate, postingDate?, description?, categoryId?, nature?, reversalOf?, status, idempotencyKey |
| Posting | id, journalId, accountId, signedCents |
| InstallmentPlan | id, cardId, purchaseJournalId? (null for opening), originalCents, originalDate, totalCount, categoryId, openingRemainingCents?, status |
| Installment | id, planId, sequence, allocatedCents, dueDate, billedStatementId?, paidCents, status |
| InstallmentPayment | installmentId, paymentJournalId, amountCents |
| RecurringTemplate | id, name, amountCents, variable, frequency, anchorDate, accountId, categoryId, active |
| Occurrence | templateId, scheduledDate, dueDate, estimatedCents, status, journalId? |
| Contact | id, displayName, note? |
| PersonalLoan | id, contactId, accountId, direction, reason, originalCents, dueDate?, originJournalId? |
| Reconciliation | accountId, asOfDate, expectedCents, observedCents, adjustmentJournalId?, reason? |
| RatePeriod | accountId, effectiveFrom, annualRateDecimal, convention?, metadata? (future calculator) |
| Budget | month YYYY-MM, categoryId? (null overall), limitCents, templateId? |
| Goal | name, targetCents, targetDate?, plannedMonthlyCents?, priority, status |
| GoalAllocation | goalId, accountId, mode (whole/earmarked), amountCents? |
| AuditEvent | entityId, action, timestamp, revision, change metadata |
Use journal-derived loan and account balances. Opening statement/plan records do not create new liabilities. Define migrations and versioned backup format. Future cloud adapter must preserve IDs, atomicity and ownership boundaries; sync conflict strategy deferred.

