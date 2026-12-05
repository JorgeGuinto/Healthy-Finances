import type { State } from '../domain/models';
import type { UnitOfWork } from './ports';
import { FinanceService, actualDate, post, audit, recordMovement } from './services';
import { metadata } from './seed';
import { initializationSchema, type InitializationInput } from '../domain/initializationSchema';
import { validateState } from '../domain/validation';
import { ensure } from '../domain/errors';
import { sum, money } from '../domain/money';
import { balance } from '../domain/ledger';
import { position, monthlyPlan, savingsProgress, goalResults } from '../domain/planning';
import { monthlyEquivalent } from '../domain/obligations';
import { cardSummary } from '../domain/cards';
export function assertEmptyFinancialData(s: State) {
  ensure(
    !s.profile.initialization &&
      !s.accounts.some((a) => !['category', 'opening', 'adjustment'].includes(a.subtype)) &&
      Object.entries(s).every(
        ([k, v]) =>
          ['profile', 'accounts', 'categories', 'audit'].includes(k) ||
          !Array.isArray(v) ||
          v.length === 0,
      ),
    'IMPORT_NONEMPTY',
    'La inicialización requiere datos financieros vacíos. Exporta un respaldo primero. Esta versión no tiene restablecimiento: no se borrará ni reemplazará nada automáticamente.',
  );
}
export function parseInitialization(text: string): InitializationInput {
  ensure(text.length <= 20 * 1024 * 1024, 'IMPORT_SIZE', 'El archivo supera 20 MB.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no contiene JSON válido.');
  }
  const parsed = initializationSchema.safeParse(data);
  ensure(
    parsed.success,
    'IMPORT_SCHEMA',
    parsed.success
      ? ''
      : parsed.error.issues
          .slice(0, 12)
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join('\n'),
  );
  return parsed.data;
}
function rename(s: State, from: string, to: string) {
  const replace = (v: unknown): unknown =>
    v === from
      ? to
      : Array.isArray(v)
        ? v.map(replace)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replace(x)]))
          : v;
  Object.assign(s, replace(s));
}
export interface InitializationPreview {
  input: InitializationInput;
  state: State;
  baseline: string;
  warnings: string[];
}
export async function previewInitialization(
  repository: UnitOfWork,
  input: InitializationInput,
): Promise<InitializationPreview> {
  const data = parseInitialization(JSON.stringify(input)),
    base = await repository.read();
  assertEmptyFinancialData(base);
  actualDate(data.initializationDate);
  const s = structuredClone(base),
    warnings: string[] = [];
  const staged: UnitOfWork = {
    read: async () => structuredClone(s),
    run: async (work) => work(s),
    replace: async () => {
      throw new Error('No se permite reemplazar durante inicialización.');
    },
  };
  const service = new FinanceService(staged),
    meta = () => metadata(s.profile.id);
  const rows = Object.values(data).filter(Array.isArray).flat() as { id: string }[];
  const ids = [
    data.batchId,
    ...rows.map((r) => r.id),
    ...data.cards.map((c) => c.accountId),
    ...data.debts.map((d) => d.accountId),
  ];
  ensure(
    new Set(ids).size === ids.length,
    'IMPORT_IDS',
    'Los identificadores deben ser únicos entre todas las entidades, cuentas y lote.',
  );
  const existing = new Set([
    s.profile.id,
    ...s.accounts.map((a) => a.id),
    ...s.categories.map((c) => c.id),
    ...s.audit.map((a) => a.id),
  ]);
  ensure(
    ids.every((id) => !existing.has(id)),
    'IMPORT_IDS',
    'Un identificador coincide con la configuración existente. Usa UUID nuevos.',
  );
  const institution = (id?: string) => {
    if (!id) return undefined;
    const item = data.institutions.find((i) => i.id === id);
    ensure(item, 'REFERENCE', 'Institución inexistente.');
    return item.name;
  };
  for (const g of data.groups) institution(g.institutionId);
  for (const c of data.categories) {
    const a = {
      ...meta(),
      name: c.name,
      type: c.direction,
      subtype: 'category' as const,
      confirmed: true,
      archived: false,
    };
    s.accounts.push(a);
    s.categories.push({ ...meta(), ...c, ledgerAccountId: a.id, archived: false });
  }
  for (const a of data.accounts) {
    ensure(
      !a.groupId || data.groups.some((g) => g.id === a.groupId),
      'REFERENCE',
      'El padre debe ser un grupo sin saldo contable, no otra cuenta.',
    );
    const created = await service.createAccount(
      {
        name: a.name,
        subtype: a.subtype,
        institution: institution(a.institutionId),
        date: data.initializationDate,
        openingCents: a.openingCents ?? undefined,
      },
      a.id,
    );
    rename(s, created, a.id);
    if (a.openingCents === null)
      warnings.push(`${a.name}: saldo desconocido; excluido de totales confirmados.`);
  }
  for (const c of data.cards) {
    const id = await service.cards.create(
      { ...c.config, name: c.name, institution: institution(c.institutionId) ?? '' },
      {
        date: data.initializationDate,
        totalDebtCents: c.openingDebtCents ?? undefined,
        billedCents: c.billedCents,
        unbilledCents: c.unbilledCents,
        futureCents: c.futureCents,
      },
      c.id,
    );
    const account = s.cards.find((x) => x.id === id)!.accountId;
    rename(s, id, c.id);
    rename(s, account, c.accountId);
    if (c.openingDebtCents === null)
      warnings.push(`${c.name}: deuda desconocida; posición parcial.`);
  }
  for (const st of data.statements) {
    ensure(
      st.closingDate <= data.initializationDate,
      'IMPORT_DATE',
      'Los estados iniciales deben cerrar antes o en la fecha inicial.',
    );
    await service.cards.statement(st, st.id);
  }
  for (const p of data.installmentPlans) await service.cards.existingPlan(p, p.id);
  const equity = s.accounts.find((a) => a.subtype === 'opening')!;
  for (const d of data.debts) {
    const a = {
      ...meta(),
      id: d.accountId,
      name: d.person ?? 'Persona sin identificar',
      type: d.direction,
      subtype: 'personal' as const,
      confirmed: true,
      archived: false,
      openingDate: data.initializationDate,
    };
    s.accounts.push(a);
    const amount = d.direction === 'receivable' ? d.remainingCents : -d.remainingCents;
    const j = post(s, 'opening', data.initializationDate, `initial-debt:${d.id}`, [
      [a.id, amount],
      [equity.id, -amount],
    ]);
    s.debts.push({
      ...meta(),
      id: d.id,
      accountId: a.id,
      person: d.person,
      direction: d.direction,
      origin: 'opening',
      originalCents: d.remainingCents,
      date: data.initializationDate,
      dueDate: d.dueDate,
      description: d.description,
      originJournalId: j.id,
      cancelled: false,
    });
  }
  for (const t of data.transactions) {
    actualDate(t.date);
    if (t.mode === 'information') {
      ensure(
        t.date <= data.initializationDate,
        'IMPORT_DATE',
        'Una transacción posterior a la fecha inicial no puede ser solo informativa.',
      );
      ensure(
        t.kind === 'expense' || t.kind === 'income',
        'IMPORT_HISTORY',
        'Historia informativa admite gasto o ingreso; no transferencias.',
      );
      ensure(
        !t.destinationId,
        'IMPORT_HISTORY',
        'Destino solo se admite en transferencias contables.',
      );
      if (t.personalCents !== undefined || t.recoverableDebtIds?.length) {
        ensure(
          t.kind === 'expense' && t.personalCents !== undefined && !t.installmentPlanId,
          'IMPORT_SHARED',
          'División histórica inválida.',
        );
        const debts = (t.recoverableDebtIds ?? []).map((id) =>
          data.debts.find((d) => d.id === id && d.direction === 'receivable'),
        );
        ensure(
          debts.every(Boolean) &&
            sum([t.personalCents!, ...debts.map((d) => d!.remainingCents)]) <= t.amountCents,
          'IMPORT_SHARED',
          'La parte personal y los adeudos pendientes no pueden exceder el gasto histórico.',
        );
      }
      s.historicalInfo.push({
        nature: t.nature,
        ...meta(),
        id: t.id,
        date: t.date,
        direction: t.kind,
        amountCents: t.amountCents,
        accountId: t.accountId,
        categoryId: t.categoryId,
        description: t.description,
        merchant: t.merchant,
        personalCents: t.personalCents,
        recoverableDebtIds: t.recoverableDebtIds,
        installmentPlanId: t.installmentPlanId,
      });
    } else {
      ensure(
        t.date > data.initializationDate,
        'IMPORT_DATE',
        'Transacciones contables requieren fecha posterior al saldo inicial.',
      );
      ensure(
        t.personalCents === undefined && !t.recoverableDebtIds && !t.installmentPlanId,
        'IMPORT_TRANSACTION',
        'Divisiones/MSI históricos requieren modo information. Registra nuevas compras compartidas o MSI desde sus módulos.',
      );
      const id = recordMovement(s, {
        ...t,
        accountId: t.accountId ?? '',
        key: `initial-transaction:${t.id}`,
      });
      rename(s, id, t.id);
    }
  }
  for (const p of data.installmentPlans) {
    const history = s.historicalInfo.filter((h) => h.installmentPlanId === p.id);
    ensure(
      history.every(
        (h) =>
          h.direction === 'expense' && h.date < p.firstDueDate && h.categoryId === p.categoryId,
      ) && sum(history.map((h) => h.amountCents)) <= sum([p.amountCents, -p.trackedCents]),
      'IMPORT_MSI',
      'Las cuotas históricas no pueden repetir cuotas pendientes ni exceder el principal previo.',
    );
    ensure(
      new Set(history.map((h) => h.date)).size === history.length,
      'IMPORT_MSI',
      'Cuota histórica duplicada para el mismo plan y fecha.',
    );
  }
  for (const r of data.refunds)
    s.refundRequests.push({
      ...meta(),
      ...r,
      history: [{ status: r.status, at: new Date().toISOString() }],
    });
  for (const r of data.recurring) s.recurring.push({ ...meta(), ...r });
  for (const i of data.expectedIncome) s.expectedIncome.push({ ...meta(), ...i });
  for (const b of data.budgets) s.budgets.push({ ...meta(), ...b });
  for (const t of data.savingsTargets) s.savingsTargets.push({ ...meta(), ...t });
  for (const g of data.goals) await service.planning.goal(g, g.id);
  for (const g of data.groups) {
    const children = data.accounts.filter((a) => a.groupId === g.id);
    if (children.some((a) => a.openingCents === null))
      warnings.push(`${g.name}: total de subcuentas incompleto.`);
    else if (
      g.reportedTotalCents !== null &&
      sum(children.map((a) => a.openingCents!)) !== g.reportedTotalCents
    )
      warnings.push(
        `${g.name}: total declarado ${money(g.reportedTotalCents)} distinto de subcuentas ${money(sum(children.map((a) => a.openingCents!)))}; no se contabiliza el total padre.`,
      );
  }
  for (const c of s.cards) {
    const summary = cardSummary(s, c);
    if (summary.remaining === undefined)
      warnings.push(
        `Tarjeta ${s.accounts.find((a) => a.id === c.accountId)?.name}: pago restante sin verificar; no equivale a cero.`,
      );
    const st = s.statements
      .filter((st) => st.cardId === c.id)
      .sort((a, b) => b.closingDate.localeCompare(a.closingDate))[0];
    if (st && c.openingBilledCents !== undefined && st.balanceCents !== c.openingBilledCents)
      warnings.push(
        `Tarjeta ${s.accounts.find((a) => a.id === c.accountId)?.name}: saldo del último estado distinto del facturado inicial; revisa pagos previos y fechas.`,
      );
    if (summary.discrepancy)
      warnings.push(
        `Tarjeta ${s.accounts.find((a) => a.id === c.accountId)?.name}: diferencia de disponible ${money(summary.discrepancy)}.`,
      );
    if (
      c.openingFutureCents === undefined ||
      c.openingBilledCents === undefined ||
      c.openingUnbilledCents === undefined
    )
      warnings.push(
        `Tarjeta ${s.accounts.find((a) => a.id === c.accountId)?.name}: desglose inicial incompleto.`,
      );
  }
  for (const u of data.unresolved)
    warnings.push(`${u.name}: ${u.reason} (importe desconocido, excluido).`);
  warnings.push(
    'La historia informativa no mueve saldos. Confirma que el saldo inicial ya incluye esos movimientos y el principal de MSI/deudas.',
  );
  s.profile.initialization = {
    batchId: data.batchId,
    date: data.initializationDate,
    importedAt: new Date().toISOString(),
    institutions: data.institutions,
    groups: data.groups,
    accounts: [
      ...data.accounts.map((a) => ({
        accountId: a.id,
        institutionId: a.institutionId,
        groupId: a.groupId,
        annualRate: a.annualRate,
        purpose: a.purpose,
      })),
      ...data.cards.map((c) => ({
        accountId: c.accountId,
        institutionId: c.institutionId,
        annualRate: c.config.annualRate,
      })),
    ],
    unresolved: data.unresolved,
    warnings,
  };
  audit(s, data.batchId, 'create');
  validateState(s);
  return { input: data, state: s, baseline: JSON.stringify(base), warnings };
}
export async function commitInitialization(
  repository: UnitOfWork,
  preview: InitializationPreview,
  confirmed: boolean,
) {
  ensure(confirmed, 'IMPORT_CONFIRM', 'Confirma expresamente los saldos y advertencias.');
  // Rebuild from canonical input: never trust a caller-modified preview state.
  const rebuilt = await previewInitialization(repository, preview.input);
  ensure(
    rebuilt.baseline === preview.baseline,
    'IMPORT_STALE',
    'Los datos cambiaron. Genera una vista previa nueva.',
  );
  await repository.run((s) => {
    assertEmptyFinancialData(s);
    ensure(
      JSON.stringify(s) === rebuilt.baseline,
      'IMPORT_STALE',
      'Los datos cambiaron antes de confirmar.',
    );
    Object.assign(s, rebuilt.state);
  });
}
export function initializationSummary(p: InitializationPreview) {
  const s = p.state,
    month = p.input.initializationDate.slice(0, 7);
  return {
    accounts: s.accounts
      .filter((a) => ['asset', 'liability', 'receivable', 'payable'].includes(a.type))
      .map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        cents: a.confirmed ? balance(s, a.id) : undefined,
      })),
    position: position(s, p.input.initializationDate),
    plan: monthlyPlan(s, month),
    recurring: sum(s.recurring.filter((r) => r.status === 'active').map(monthlyEquivalent)),
    budgets: sum(
      s.budgets
        .filter((b) => b.month === month && !b.overall && !b.archived && !b.deleted)
        .map((b) => b.limitCents),
    ),
    savings: savingsProgress(s, month),
    goals: goalResults(s),
  };
}
