# M3 — Obligaciones, deudas personales y recuperaciones

Implementación local sobre M0–M2, sin recrear la aplicación. Requisitos aprobados: M3_REQUIREMENTS.md. Datos sintéticos únicamente.

## Funciones y rutas

- `#/recurrentes`: crear/editar/pausar/reanudar/archivar reglas; semanal, cada 14 días, mensual, trimestral, semestral, anual o cada N días. Importe fijo/variable, fechas, categoría, origen predeterminado, descripción y recordatorio opcional dentro de la aplicación.
- `#/proximos`: calendario generado; próximas, hoy, vencidas, pagadas y omitidas. Confirmar importe/fecha/origen real, vincular un gasto existente, omitir o reprogramar. Agenda de tarjetas y vencimientos de deudas personales por separado.
- `#/recuperar`, `#/me-deben`, `#/debo`: deudas identificadas o anónimas, préstamos otorgados/recibidos, compras por cuenta de terceros, abonos parciales/totales, edición de detalles, cancelación explícita e historial.
- `#/devoluciones`: solicitudes, estados e historial, recepción parcial/total o vínculo a una devolución financiera existente. Editar detalles antes del primer abono.
- Registrar gasto: división opcional en importes fijos o porcentajes, múltiples personas. División de gastos existentes sin volver a cargar la cuenta/tarjeta.
- Inicio: cuentas por cobrar/pagar confirmadas, devoluciones potenciales y obligaciones previstas claramente separadas. Análisis separa flujo de principal/abonos del ingreso ordinario.

## Contabilidad y decisiones

Todas las sumas monetarias usan centavos enteros seguros; porcentajes usan puntos base con intermediarios BigInt. El remanente de centavos de una división porcentual queda en la parte personal.

Una compra compartida conserva su gasto/cargo original y genera reclasificaciones vinculadas contra cuentas por cobrar, todo en una transacción. Una compra de 600 con parte personal 300 genera pasivo 600, gasto neto 300 y cuenta por cobrar 300. Si se convierte un gasto anterior, la reclasificación afecta el período de la fecha elegida; no reescribe el asiento original. Los abonos liquidan principal contra efectivo/banco, sin ingreso/gasto. Las cuentas por cobrar no son efectivo disponible.

Cancelar una deuda exige motivo y registra un ajuste de patrimonio por su pendiente; no simula un pago ni borra el historial. Los saldos se derivan del ledger. Las reglas recurrentes generan exclusivamente expectativas; los pagos requieren confirmación. La clave regla/fecha y el vínculo único del movimiento impiden duplicados. Los meses cortos conservan el ancla original. Editar una regla afecta fechas nuevas; las ocurrencias existentes conservan sus datos y se omiten/reprograman explícitamente. Se generan como máximo 500 fechas por regla/operación. El usuario extiende el horizonte desde la UI; no hay cron ni notificaciones externas.

Una solicitud de devolución no modifica saldos. La recepción reutiliza `recordCredit`, extraído del caso de uso M2, y valida el máximo reembolsable agregado por compra. Las devoluciones ordinarias ajustan gastos en la fecha recibida. MSI mantiene la política M2 de corrección explícita del calendario: en UI se registra primero en Tarjetas y después se vincula a la solicitud, sin volver a contabilizarla.

## Modelo, migración y archivos

Dexie versión 3 agrega siete tablas vacías: recurring, occurrences, debts, settlements, sharedPurchases, refundRequests, refundReceipts. Conserva nombres de bases, IDs, partidas y versiones 1/2. Nuevos tipos contables receivable/payable y asientos loan/settlement/reclassify/debt-cancel. Las personas son etiquetas opcionales en cada deuda, sin agenda externa de contactos.

Backup JSON formato 3 incluye todas las entidades. Formatos 1/2 se normalizan y validan antes de reemplazar la base atómicamente. Las transacciones abarcan ledger, vínculos y auditoría. No hay contador mutable independiente de deuda.

Archivos principales: domain/obligations.ts, domain/obligationValidation.ts, application/obligationService.ts, features/obligations/{Obligations,ObligationForms,ObligationSummary,SplitFields}. Integración en models, validation, ledger, seed, services, cardService, dexie, App, movimientos, Inicio, Análisis y Configuración. Pruebas en src/tests/obligations.test.ts.

## Verificación y aceptación

94 pruebas automatizadas (62 anteriores + 32 M3), lint, TypeScript estricto y compilación de producción. Pruebas incluyen división exacta, préstamos, abonos, cancelación, solicitudes/recepción de reembolsos, MSI vinculado, fechas, duplicados, importación de formatos anteriores, migración realista desde Dexie v2, restauración corrupta y fallas inyectadas con rollback.

En Chromium local, demostración aislada: actualización M2→M3; regla mensual sintética de 100; calendario hasta marzo; confirmación con importe real 110; compra compartida a tarjeta 600/300; cuenta por cobrar 300; abono 100 dejó pendiente 200/Parcialmente saldada; recarga conservó el saldo. Se volvió al perfil personal y no aparecieron registros demo. No se afirma prueba física en iPhone ni ejecución de todos los flujos por UI.

Aceptación manual pendiente: repetir en móvil/iPhone, confirmar abono restante 200 y cierre; préstamo recibido y pago; devolución 450 pendiente sin cambio de saldo, recepción parcial y total; restaurar exportación demo en demo; verificar pausas/ediciones y accesibilidad de todos los formularios. Los casos financieros equivalentes están cubiertos por pruebas de servicios/repositorio.

## Limitaciones explícitas

- No división de compras MSI ni devolución de compras ya divididas/reclasificadas: requieren una futura política de distribución del reembolso entre acreedores. Se rechazan sin modificar datos.
- Los abonos existentes no se reclasifican automáticamente; el vínculo de origen admite gastos/ingresos existentes y los reembolsos de comercio admiten movimientos existentes.
- Las cancelaciones son ajustes patrimoniales, no clasificación fiscal de pérdida/ganancia.
- No reconstrucción anterior a saldos iniciales, ni datos reales, nube, banca, intereses automáticos o distribución de nómina.
- Los datos y exportaciones siguen sin cifrado de aplicación. Persistencia de grafo completo y chunk principal >500 kB siguen como límites de rendimiento.
- Los objetivos/presupuestos no formaron parte de M3. El usuario solicitó M4 posteriormente; esa nueva solicitud autoriza la continuación, conservando estas notas de aceptación.
