import { useState } from 'react';
import type { Card, State, Statement } from '../../domain/models';
import type { FinanceService } from '../../application/services';
import type { CardConfig, OpeningInput, StatementInput } from '../../application/cardService';
import { today, displayDate } from '../../domain/dates';
import { money, sum, parseMoney } from '../../domain/money';
import { balance } from '../../domain/ledger';
import { currentStatements, monthDate, statementRemaining } from '../../domain/cards';
import { ActionForm, Notice } from '../../shared/ui';
import { decimal, useInputs } from './fields';

export const statuses = [
  { id: 'active', name: 'Activa' },
  { id: 'blocked', name: 'Bloqueada temporalmente' },
  { id: 'cancelled', name: 'Cancelada' },
  { id: 'archived', name: 'Archivada' },
];
export function CardForm({
  service,
  state,
  card,
  openingOnly = false,
  done,
}: {
  service: FinanceService;
  state: State;
  card?: Card;
  openingOnly?: boolean;
  done: () => Promise<void>;
}) {
  const a = state.accounts.find((a) => a.id === card?.accountId);
  const [review, setReview] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs(
    {
      name: a?.name ?? '',
      institution: a?.institution ?? '',
      limit: decimal(card?.limitCents),
      last4: card?.last4 ?? '',
      color: card?.color ?? '#075e4a',
      rate: card?.annualRate ?? '',
      closing: String(card?.closingDay ?? ''),
      due: String(card?.dueDay ?? ''),
      status: card?.status ?? 'active',
      aliases: card?.aliases.join(', ') ?? '',
      date: today(),
      total: '',
      billed: '',
      unbilled: '',
      future: '',
      available: decimal(card?.reportedAvailableCents),
      credit: '',
      statement: 'no',
      statementBalance: '',
      required: '',
      minimum: '',
      paid: '',
      periodStart: today(),
      closingDate: today(),
      dueDate: monthDate(today(), 1),
    },
    () => setReview(false),
  );
  function initial(): OpeningInput {
    return {
      date: f.v.date!,
      totalDebtCents: f.optional('total'),
      billedCents: f.optional('billed'),
      unbilledCents: f.optional('unbilled'),
      futureCents: f.optional('future'),
      reportedAvailableCents: f.optional('available'),
      creditCents: f.optional('credit'),
    };
  }
  return (
    <ActionForm
      label={
        review ? (card && !openingOnly ? 'Guardar cambios' : 'Confirmar apertura') : 'Revisar datos'
      }
      onSubmit={async () => {
        const config: CardConfig = {
          name: f.v.name!,
          institution: f.v.institution!,
          limitCents: f.optional('limit'),
          last4: f.v.last4 || undefined,
          color: f.v.color!,
          annualRate: f.v.rate || undefined,
          closingDay: f.v.closing ? Number(f.v.closing) : undefined,
          dueDay: f.v.due ? Number(f.v.due) : undefined,
          status: f.v.status as Card['status'],
          aliases: f.v
            .aliases!.split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        };
        if (!review) {
          if (!card || openingOnly) initial();
          setReview(true);
          return;
        }
        if (openingOnly && card) await service.cards.initialize(card.id, initial());
        else if (card) await service.cards.configure(card.id, config);
        else {
          const st =
            f.v.statement === 'yes'
              ? {
                  periodStart: f.v.periodStart!,
                  closingDate: f.v.closingDate!,
                  dueDate: f.v.dueDate!,
                  balanceCents: f.amount('statementBalance'),
                  requiredCents: f.amount('required'),
                  minimumCents: f.amount('minimum'),
                  settledBeforeTrackingCents: f.optional('paid'),
                }
              : undefined;
          await service.cards.create(config, initial(), key, st);
        }
        await done();
      }}
    >
      {!openingOnly && (
        <>
          <div className="form-grid">
            {f.input('name', 'Nombre de la tarjeta', 'text', true)}
            {f.input('institution', 'Institución', 'text', true)}
          </div>
          <div className="form-grid">
            {f.input('limit', 'Límite de crédito · MXN (opcional)', 'money')}
            {f.input('last4', 'Últimos 4 dígitos (opcional)')}
          </div>
          <div className="form-grid">
            {f.input('closing', 'Día de corte (1–31, opcional)', 'number')}
            {f.input('due', 'Día de pago (1–31, opcional)', 'number')}
          </div>
          <div className="form-grid">
            {f.input('color', 'Color', 'color')}
            {f.input('rate', 'Tasa anual % (opcional; sin cálculo automático)')}
          </div>
          {f.select('status', 'Estado', statuses, true)}
          {f.input('aliases', 'Alias físicos/virtuales separados por coma (opcional)')}
        </>
      )}
      {(!card || openingOnly) && (
        <>
          <Notice>
            Ingresa saldos pendientes a la fecha inicial. Los pagos anteriores ya deben estar
            descontados de la deuda total. Los estados y MSI existentes se agregan como información,
            sin repetir esa deuda.
          </Notice>
          <div className="form-grid">
            {f.input('date', 'Fecha de inicialización', 'date', true)}
            {f.input(
              'total',
              'Deuda total pendiente · MXN',
              'money',
              false,
              'Vacío = saldo aún no confirmado; escribe 0 si no debes.',
            )}
          </div>
          <div className="form-grid">
            {f.input('billed', 'Deuda facturada pendiente (opcional)', 'money')}
            {f.input('unbilled', 'Compras no facturadas (opcional)', 'money')}
            {f.input('future', 'MSI futuros no facturados (opcional)', 'money')}
            {f.input('credit', 'Saldo a favor, con deuda cero (opcional)', 'money')}
          </div>
          {f.input('available', 'Disponible reportado por el banco (opcional)', 'money')}
          {!card && (
            <details>
              <summary>Último estado de cuenta y pagos previos</summary>
              {f.select(
                'statement',
                'Registrar estado inicial',
                [
                  { id: 'no', name: 'Ahora no; información pendiente' },
                  { id: 'yes', name: 'Sí, registrar snapshot histórico' },
                ],
                true,
              )}
              {f.v.statement === 'yes' && (
                <>
                  <div className="form-grid">
                    {f.input('periodStart', 'Inicio del período', 'date', true)}
                    {f.input('closingDate', 'Corte real', 'date', true)}
                    {f.input('dueDate', 'Vencimiento real', 'date', true)}
                  </div>
                  <div className="form-grid">
                    {f.input('statementBalance', 'Saldo histórico del estado', 'money', true)}
                    {f.input('required', 'Pago original para no generar intereses', 'money', true)}
                    {f.input('minimum', 'Pago mínimo', 'money', true)}
                    {f.input(
                      'paid',
                      'Pagos/créditos previos ya aplicados',
                      'money',
                      false,
                      'Vacío = no verificado; 0 = confirmado sin pagos previos.',
                    )}
                  </div>
                </>
              )}
            </details>
          )}
        </>
      )}
      {review && (
        <Notice>
          <strong>Revisa antes de guardar.</strong>
          {!card || openingOnly ? (
            <>
              <p>
                Deuda inicial:{' '}
                {f.optional('total') === undefined ? 'No confirmada' : money(f.amount('total'))}.
              </p>
              <p>
                Desglose conocido:{' '}
                {money(
                  sum([
                    f.optional('billed') ?? 0,
                    f.optional('unbilled') ?? 0,
                    f.optional('future') ?? 0,
                  ]),
                )}
                . Campos vacíos permanecen sin verificar.
              </p>
              <p>
                La apertura no genera ingresos ni gastos. Los planes existentes se detallan después
                desde «MSI existente».
              </p>
            </>
          ) : (
            <p>
              Se conserva el historial y la deuda, incluso si bloqueas, cancelas o archivas la
              tarjeta.
            </p>
          )}
        </Notice>
      )}
    </ActionForm>
  );
}
export function StatementForm({
  service,
  card,
  statement,
  done,
}: {
  service: FinanceService;
  card: Card;
  statement?: Statement;
  done: () => Promise<void>;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    periodStart: statement?.periodStart ?? today(),
    closingDate: statement?.closingDate ?? today(),
    dueDate: statement?.dueDate ?? monthDate(today(), 1),
    balanceCents: decimal(statement?.balanceCents),
    requiredCents: decimal(statement?.requiredCents),
    minimumCents: decimal(statement?.minimumCents),
    settledBeforeTrackingCents: decimal(statement?.settledBeforeTrackingCents),
    regularCents: decimal(statement?.regularCents),
    billedInstallmentsCents: decimal(statement?.billedInstallmentsCents),
    futureCents: decimal(statement?.futureCents),
    interestCents: decimal(statement?.interestCents),
    feesCents: decimal(statement?.feesCents),
    taxesCents: decimal(statement?.taxesCents),
    paymentsCents: decimal(statement?.paymentsCents),
    refundsCents: decimal(statement?.refundsCents),
    reportedAvailableCents: decimal(statement?.reportedAvailableCents),
    reportedDebtCents: decimal(statement?.reportedDebtCents),
    remainingOverrideCents: decimal(statement?.remainingOverrideCents),
    overrideReason: statement?.overrideReason ?? '',
  });
  return (
    <ActionForm
      label={statement ? 'Guardar nueva versión' : 'Guardar estado de cuenta'}
      onSubmit={async () => {
        const input: StatementInput = {
          cardId: card.id,
          periodStart: f.v.periodStart!,
          closingDate: f.v.closingDate!,
          dueDate: f.v.dueDate!,
          balanceCents: f.amount('balanceCents'),
          requiredCents: f.amount('requiredCents'),
          minimumCents: f.amount('minimumCents'),
          settledBeforeTrackingCents: f.optional('settledBeforeTrackingCents'),
          regularCents: f.optional('regularCents'),
          billedInstallmentsCents: f.optional('billedInstallmentsCents'),
          futureCents: f.optional('futureCents'),
          interestCents: f.optional('interestCents'),
          feesCents: f.optional('feesCents'),
          taxesCents: f.optional('taxesCents'),
          paymentsCents: f.optional('paymentsCents'),
          refundsCents: f.optional('refundsCents'),
          reportedAvailableCents: f.optional('reportedAvailableCents'),
          reportedDebtCents: f.optional('reportedDebtCents'),
          remainingOverrideCents: f.optional('remainingOverrideCents'),
          overrideReason: f.v.overrideReason || undefined,
        };
        await service.cards.statement(input, key, statement?.id);
        await done();
      }}
    >
      <Notice>
        Valores históricos del banco. Guardar este estado no crea cargos, gastos ni pagos. Registra
        intereses y comisiones faltantes por separado.
      </Notice>
      <div className="form-grid">
        {f.input('periodStart', 'Inicio del período', 'date', true)}
        {f.input('closingDate', 'Corte real', 'date', true)}
        {f.input('dueDate', 'Fecha límite real', 'date', true)}
      </div>
      <div className="form-grid">
        {f.input('balanceCents', 'Saldo histórico del estado', 'money', true)}
        {f.input('requiredCents', 'Pago original para no generar intereses', 'money', true)}
        {f.input('minimumCents', 'Pago mínimo', 'money', true)}
        {f.input(
          'settledBeforeTrackingCents',
          'Pagos previos a la inicialización',
          'money',
          false,
          'Para un estado nuevo escribe 0. Vacío mantiene el pago pendiente sin verificar.',
        )}
      </div>
      <details>
        <summary>Desglose reportado por el banco (opcional)</summary>
        <div className="form-grid">
          {[
            ['regularCents', 'Compras regulares'],
            ['billedInstallmentsCents', 'MSI facturados'],
            ['futureCents', 'MSI futuros'],
            ['interestCents', 'Intereses'],
            ['feesCents', 'Comisiones'],
            ['taxesCents', 'Impuestos'],
            ['paymentsCents', 'Pagos del período'],
            ['refundsCents', 'Devoluciones del período'],
            ['reportedAvailableCents', 'Disponible reportado'],
            ['reportedDebtCents', 'Deuda total reportada'],
          ].map(([key, label]) => f.input(key!, label!, 'money'))}
        </div>
      </details>
      <details>
        <summary>Corrección del pago requerido confirmada por el banco</summary>
        {f.input(
          'remainingOverrideCents',
          'Base corregida antes de asignaciones registradas',
          'money',
          false,
          'Las asignaciones existentes y futuras se restan de esta base. No modifica la deuda ni el saldo histórico.',
        )}
        {f.input('overrideReason', 'Motivo de la corrección')}
      </details>
    </ActionForm>
  );
}
export function PaymentForm({
  service,
  state,
  card,
  done,
}: {
  service: FinanceService;
  state: State;
  card: Card;
  done: () => Promise<void>;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const f = useInputs({
    source: '',
    amount: '',
    date: today(),
    statement: '',
    qualifying: '0',
    status: 'confirmed',
    description: '',
  });
  const statements = currentStatements(state, card.id);
  return (
    <ActionForm
      label="Registrar pago"
      onSubmit={async () => {
        await service.cards.payment(
          {
            cardId: card.id,
            sourceId: f.v.source!,
            amountCents: f.amount('amount'),
            date: f.v.date!,
            statementRootId: f.v.statement || undefined,
            qualifyingCents: f.amount('qualifying'),
            pending: f.v.status === 'pending',
            description: f.v.description || undefined,
          },
          key,
        );
        await done();
      }}
    >
      <Notice>
        El pago reduce tu cuenta de origen y tu deuda; no es un gasto nuevo. Un pago pendiente no
        cambia saldos hasta confirmarlo.
      </Notice>
      {f.input('amount', 'Importe del pago · MXN', 'money', true)}
      {f.select(
        'source',
        'Cuenta de origen',
        state.accounts
          .filter((a) => a.type === 'asset' && a.confirmed && !a.archived)
          .map((a) => ({ id: a.id, name: a.name })),
        true,
      )}
      {f.input('date', 'Fecha del pago', 'date', true)}
      {f.select(
        'status',
        'Estado del pago',
        [
          { id: 'confirmed', name: 'Confirmado' },
          { id: 'pending', name: 'Pendiente de confirmar' },
        ],
        true,
      )}
      {f.select(
        'statement',
        'Aplicar a estado de cuenta (opcional)',
        statements.map((st) => ({
          id: st.rootId,
          name: `Corte ${st.closingDate} · pendiente ${statementRemaining(state, st) === undefined ? 'sin verificar' : money(statementRemaining(state, st)!)}`,
        })),
      )}
      {f.input(
        'qualifying',
        'Importe que el banco aplica al estado · MXN',
        'money',
        true,
        'Escribe 0 si no asignas este pago a un estado.',
      )}
      {f.input('description', 'Descripción (opcional)')}
    </ActionForm>
  );
}
export function ReconcileCardForm({
  service,
  state,
  card,
  done,
}: {
  service: FinanceService;
  state: State;
  card: Card;
  done: () => Promise<void>;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<{ expected: number; delta: number }>();
  const f = useInputs({ date: today(), observed: '', reason: '' }, () => setPreview(undefined));
  return (
    <ActionForm
      label={preview ? 'Confirmar ajuste patrimonial' : 'Revisar diferencia'}
      onSubmit={async () => {
        if (!preview) {
          const current = await service.read();
          const expected = balance(current, card.accountId, f.v.date!);
          setPreview({ expected, delta: sum([-parseMoney(f.v.observed!, true), -expected]) });
          return;
        }
        try {
          await service.cards.reconcile(
            card.id,
            f.v.date!,
            parseMoney(f.v.observed!, true),
            preview.expected,
            f.v.reason!,
            key,
          );
          await done();
        } catch (e) {
          setPreview(undefined);
          throw e;
        }
      }}
    >
      <p>Deuda actual registrada: {money(Math.max(0, -balance(state, card.accountId)))}.</p>
      {f.input('date', 'Saldo al cierre del día', 'date', true)}
      {f.input(
        'observed',
        'Deuda observada · MXN',
        'money',
        true,
        'Usa un valor negativo si el banco confirma saldo a favor.',
      )}
      {f.input('reason', 'Motivo (opcional)')}
      {preview && (
        <Notice warning>
          Saldo contable esperado: {money(-preview.expected)}. Cambio en la cuenta del pasivo:{' '}
          {money(preview.delta)}. Se registrará contra patrimonio, no como ingreso o gasto.
        </Notice>
      )}
      <p className="muted">
        La conciliación conserva la diferencia y bloquea nuevas operaciones con fecha igual o
        anterior al día conciliado.
      </p>
    </ActionForm>
  );
}
export function ReportForm({
  service,
  card,
  done,
}: {
  service: FinanceService;
  card: Card;
  done: () => Promise<void>;
}) {
  const f = useInputs({
    available: decimal(card.reportedAvailableCents),
    pending: decimal(card.pendingAuthorizationsCents),
    date: card.reportedAt ?? today(),
  });
  return (
    <ActionForm
      onSubmit={async () => {
        await service.cards.report(
          card.id,
          f.optional('available'),
          f.optional('pending'),
          f.v.date!,
        );
        await done();
      }}
    >
      <Notice>Información reportada; no modifica la deuda confirmada ni crea movimientos.</Notice>
      {f.input('available', 'Crédito disponible reportado · MXN (opcional)', 'money')}
      {f.input('pending', 'Autorizaciones pendientes · MXN (opcional)', 'money')}
      {f.input('date', 'Fecha de la consulta', 'date', true)}
    </ActionForm>
  );
}
export function StatementLabel({ statement }: { statement: Statement }) {
  return (
    <span>
      Corte {displayDate(statement.closingDate)} · vence {displayDate(statement.dueDate)}
    </span>
  );
}

export function OpeningDetailsForm({
  service,
  card,
  done,
}: {
  service: FinanceService;
  card: Card;
  done: () => Promise<void>;
}) {
  const f = useInputs({
    billed: decimal(card.openingBilledCents),
    unbilled: decimal(card.openingUnbilledCents),
    future: decimal(card.openingFutureCents),
    reason: '',
  });
  return (
    <ActionForm
      label="Guardar desglose sin cambiar deuda"
      onSubmit={async () => {
        await service.cards.openingDetails(
          card.id,
          f.optional('billed'),
          f.optional('unbilled'),
          f.optional('future'),
          f.v.reason!,
        );
        await done();
      }}
    >
      <Notice>
        Estos componentes corresponden a la fecha de apertura, no al saldo actual. No crean ni
        modifican asientos. Su suma no puede exceder la deuda de apertura.
      </Notice>
      {f.input('billed', 'Deuda inicial facturada', 'money')}
      {f.input('unbilled', 'Compras iniciales sin facturar', 'money')}
      {f.input('future', 'MSI iniciales futuros', 'money')}
      {f.input('reason', 'Motivo de la actualización', 'text', true)}
    </ActionForm>
  );
}
