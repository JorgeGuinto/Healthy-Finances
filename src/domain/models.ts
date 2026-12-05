export interface Meta {
  id: string;
  profileId: string;
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  revision: number;
}
export interface Profile {
  initialization?: import('./initializationSchema').InitializationMetadata;
  id: string;
  schemaVersion: 1;
  locale: 'es-MX';
  currency: 'MXN';
  timezone: 'America/Mexico_City';
  mode: 'real' | 'demo';
  createdAt: string;
  updatedAt: string;
}
export type AccountType =
  'asset' | 'liability' | 'income' | 'expense' | 'equity' | 'receivable' | 'payable';
export type Subtype =
  | 'debit'
  | 'savings'
  | 'cash'
  | 'pocket'
  | 'card'
  | 'category'
  | 'opening'
  | 'adjustment'
  | 'personal';
export interface Account extends Meta {
  name: string;
  type: AccountType;
  subtype: Subtype;
  institution?: string;
  openingDate?: string;
  confirmed: boolean;
  archived: boolean;
}
export interface Category extends Meta {
  name: string;
  parentId?: string;
  direction: 'income' | 'expense';
  ledgerAccountId: string;
  archived: boolean;
}
export type Nature =
  'necesidad' | 'compromiso' | 'deseo' | 'desarrollo personal' | 'generación de ingresos';
export type JournalKind =
  | 'opening'
  | 'expense'
  | 'income'
  | 'transfer'
  | 'interest'
  | 'reconciliation'
  | 'reversal'
  | 'card-payment'
  | 'refund'
  | 'cashback'
  | 'loan'
  | 'settlement'
  | 'reclassify'
  | 'debt-cancel';
export interface Journal extends Meta {
  kind: JournalKind;
  effectiveDate: string;
  postingDate: string;
  description?: string;
  nature?: Nature;
  categoryId?: string;
  reversalOf?: string;
  refundOf?: string;
  merchant?: string;
  status: 'confirmed';
  idempotencyKey: string;
}
export interface Posting extends Meta {
  journalId: string;
  accountId: string;
  signedCents: number;
}
export interface Reconciliation extends Meta {
  accountId: string;
  asOfDate: string;
  expectedCents: number;
  observedCents: number;
  adjustmentJournalId: string;
  reason?: string;
}
export interface AuditEvent extends Meta {
  entityId: string;
  action: 'create' | 'update' | 'archive' | 'reactivate' | 'reverse' | 'restore';
  before?: string;
}
export interface Card extends Meta {
  accountId: string;
  limitCents?: number;
  closingDay?: number;
  dueDay?: number;
  last4?: string;
  color: string;
  annualRate?: string;
  aliases: string[];
  status: 'active' | 'blocked' | 'cancelled' | 'archived';
  openingBilledCents?: number;
  openingUnbilledCents?: number;
  openingFutureCents?: number;
  reportedAvailableCents?: number;
  reportedAt?: string;
  pendingAuthorizationsCents?: number;
}
export interface Statement extends Meta {
  cardId: string;
  rootId: string;
  supersedesId?: string;
  version: number;
  periodStart: string;
  closingDate: string;
  dueDate: string;
  balanceCents: number;
  requiredCents: number;
  minimumCents: number;
  settledBeforeTrackingCents?: number;
  regularCents?: number;
  billedInstallmentsCents?: number;
  futureCents?: number;
  interestCents?: number;
  feesCents?: number;
  taxesCents?: number;
  paymentsCents?: number;
  refundsCents?: number;
  reportedAvailableCents?: number;
  reportedDebtCents?: number;
  remainingOverrideCents?: number;
  overrideReason?: string;
}
export interface StatementAllocation extends Meta {
  statementRootId: string;
  journalId: string;
  amountCents: number;
}
export interface CardPayment extends Meta {
  cardId: string;
  sourceId: string;
  amountCents: number;
  date: string;
  description?: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  journalId?: string;
  idempotencyKey: string;
  statementRootId?: string;
  qualifyingCents: number;
}
export interface InstallmentPlan extends Meta {
  cardId: string;
  purchaseJournalId?: string;
  originalCents: number;
  originalDate: string;
  totalCount: number;
  categoryId: string;
  trackedCents: number;
  billedBefore: number;
  paidBefore?: number;
  description?: string;
  openingFutureIncludedCents?: number;
}
export interface Installment extends Meta {
  planId: string;
  sequence: number;
  amountCents: number;
  dueDate: string;
  billed: boolean;
  statementRootId?: string;
  paidCents: number;
}
export interface InstallmentPayment extends Meta {
  installmentId: string;
  journalId: string;
  amountCents: number;
}
export interface PlanRefund extends Meta {
  planId: string;
  journalId: string;
  amountCents: number;
}
export interface State {
  budgets: Budget[];
  budgetTemplates: BudgetTemplate[];
  expectedIncome: ExpectedIncome[];
  savingsTargets: SavingsTarget[];
  goals: SavingsGoal[];
  savingsEvents: SavingsEvent[];
  historicalInfo: HistoricalInfo[];
  recurring: Recurring[];
  occurrences: Occurrence[];
  debts: PersonalDebt[];
  settlements: Settlement[];
  sharedPurchases: SharedPurchase[];
  refundRequests: RefundRequest[];
  refundReceipts: RefundReceipt[];
  profile: Profile;
  accounts: Account[];
  categories: Category[];
  journals: Journal[];
  postings: Posting[];
  reconciliations: Reconciliation[];
  audit: AuditEvent[];
  cards: Card[];
  statements: Statement[];
  statementAllocations: StatementAllocation[];
  cardPayments: CardPayment[];
  plans: InstallmentPlan[];
  installments: Installment[];
  installmentPayments: InstallmentPayment[];
  planRefunds: PlanRefund[];
}
export interface Backup {
  format: 'finanzas-local';
  version: 4;
  exportedAt: string;
  state: State;
}
export interface BudgetDefinition {
  name: string;
  limitCents: number;
  categoryIds: string[];
  classification: 'all' | 'recurring' | 'discretionary';
  overall: boolean;
}
export interface Budget extends Meta, BudgetDefinition {
  month: string;
  archived: boolean;
  deleted: boolean;
}
export interface BudgetTemplate extends Meta {
  name: string;
  definitions: BudgetDefinition[];
  archived: boolean;
}
export interface ExpectedIncome extends Meta {
  name: string;
  description?: string;
  amountCents: number;
  frequency: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'custom';
  startDate: string;
  endDate?: string;
  anchorDate?: string;
  customDays?: number;
  firstDay: number;
  secondDay: number;
  accountId?: string;
  active: boolean;
}
export interface SavingsTarget extends Meta {
  month: string;
  mode: 'amount' | 'percentage';
  amountCents: number;
  basisPoints: number;
}
export interface SavingsGoal extends Meta {
  name: string;
  description?: string;
  targetCents: number;
  targetDate?: string;
  priority: number;
  accountId?: string;
  mode: 'whole' | 'earmark';
  allocatedCents: number;
  status: 'active' | 'paused' | 'completed' | 'archived';
}
export interface SavingsEvent extends Meta {
  journalId: string;
  savingsAccountId: string;
  goalId?: string;
  direction: 'contribution' | 'withdrawal';
  amountCents: number;
}
export interface HistoricalInfo extends Meta {
  nature?: Nature;
  accountId?: string;
  personalCents?: number;
  recoverableDebtIds?: string[];
  installmentPlanId?: string;
  date: string;
  direction: 'expense' | 'income';
  amountCents: number;
  categoryId?: string;
  merchant?: string;
  description?: string;
}
export type Frequency =
  'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'custom';
export interface Recurring extends Meta {
  name: string;
  categoryId: string;
  description?: string;
  amountCents: number;
  variable: boolean;
  frequency: Frequency;
  customDays?: number;
  startDate: string;
  anchorDate: string;
  nextIndex: number;
  endDate?: string;
  accountId: string;
  status: 'active' | 'paused' | 'archived';
  reminder: boolean;
}
export interface Occurrence extends Meta {
  templateId: string;
  scheduledDate: string;
  dueDate: string;
  amountCents: number;
  accountId: string;
  categoryId: string;
  name: string;
  variable: boolean;
  status: 'planned' | 'paid' | 'skipped';
  journalId?: string;
  note?: string;
}
export interface PersonalDebt extends Meta {
  accountId: string;
  person?: string;
  direction: 'receivable' | 'payable';
  origin: 'loan' | 'shared' | 'existing' | 'opening';
  originalCents: number;
  date: string;
  dueDate?: string;
  description?: string;
  notes?: string;
  originJournalId: string;
  linkedJournalId?: string;
  cancelled: boolean;
  cancellationJournalId?: string;
}
export interface Settlement extends Meta {
  debtId: string;
  journalId: string;
  amountCents: number;
  date: string;
}
export interface SharedPurchase extends Meta {
  journalId: string;
  personalCents: number;
  totalCents: number;
  debtIds: string[];
}
export type RefundStatus =
  'planned' | 'requested' | 'approved' | 'received' | 'rejected' | 'cancelled';
export interface RefundRequest extends Meta {
  originalId: string;
  merchant: string;
  expectedCents: number;
  destinationId: string;
  requestDate: string;
  resolutionDate?: string;
  notes?: string;
  status: RefundStatus;
  history: { status: RefundStatus; at: string; note?: string }[];
}
export interface RefundReceipt extends Meta {
  requestId: string;
  journalId: string;
  amountCents: number;
}
