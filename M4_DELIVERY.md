# M4 — entrega: presupuestos, ahorro, análisis y patrimonio

Fecha: 2026-12-04. M4 implementado sobre M0–M3; no se inicia M5 ni se publica el sitio. Requisitos aprobados: M4_REQUIREMENTS.md. La aceptación en iPhone físico queda pendiente y no se declara realizada.

## Funciones y navegación

- **Presupuestos:** alta, edición por mes, archivo, eliminación recuperable, grupos de categorías y descendientes, global independiente, plantillas y copia entre meses. Meses históricos y futuros, restante negativo en exceso, porcentajes y avisos exactos de 80/100%. Referencia de mitad de mes; sin rollover.
- **Plan mensual:** fuentes esperadas semanales, cada 14 días, dos veces al mes, mensuales o cada N días; estado activo, fechas, cuenta y descripción opcionales. Separación de ingreso real, compromisos generados, capacidad presupuestada adicional, ahorro previsto y margen; pagos de tarjeta/deudas se presentan como flujo separado. No genera movimientos ficticios.
- **Objetivos:** metas mensuales fijas o porcentuales; aportes/retiros explícitos mediante transferencia nueva o existente; reversión conservando historia. Objetivos por saldo completo exclusivo o asignaciones parciales, prioridad, fechas y descripción opcionales, estados activo/pausado/completado/archivado y movimientos vinculados.
- **Análisis:** rango de fechas, navegación mensual, filtros de cuenta, categoría/descendientes, comercio, naturaleza opcional y recurrencia; ingresos, gasto personal, ahorro/tasa, recuperables, devoluciones pendientes/confirmadas, cuotas MSI, comparación mensual y presupuesto contra real. Gráfica adaptable y tablas numéricas accesibles.
- **Patrimonio:** reconstrucción del ledger por fecha efectiva, activos líquidos, receivables, pasivos personales, deuda/saldo a favor en tarjetas, patrimonio neto y líquido menos pasivos. Cobertura inicial y conciliaciones visibles; potenciales separados con fecha de referencia explícita.
- **Inicio:** enlaces a los módulos y resúmenes de presupuestos, ahorro, objetivos e ingresos esperados/reales, junto a tarjetas, obligaciones y recuperaciones de M2/M3.
- **Persistencia:** IndexedDB v4, siete tablas nuevas; respaldo formato 4 compatible con formatos 1/2/3; validación y reemplazo atómicos. Datos reales y demo siguen aislados.

## Reglas financieras y decisiones

1. `reporting.expenseFacts` es la fuente común para análisis, presupuestos y gasto asignado del dashboard. Usa el ledger y reemplaza compras MSI completas por las cuotas del calendario vigente. Facturar o pagar una cuota no crea gasto adicional.
2. Gasto normal consume su fecha efectiva; pago de tarjeta, transferencia, apertura, conciliación y principal de préstamos no son gasto. La reclasificación compartida resta la porción recuperable en su fecha efectiva. Cobrar el adeudo no produce ingreso ordinario. Una conversión posterior puede ajustar un mes posterior; no reescribe la compra original.
3. Devolución ordinaria confirmada reduce gasto en el mes de confirmación. La solicitud pendiente no lo reduce. Devolución MSI corrige explícita y atómicamente su calendario, con auditoría de importes anteriores; puede cambiar la asignación histórica de cuotas seleccionadas. La devolución se informa también por su fecha real, sin restarla otra vez del gasto asignado.
4. Cada grupo presupuestario incluye la unión de categorías y descendientes; seleccionar padre e hijo en un mismo grupo no suma dos veces. Grupos activos del mismo mes no pueden solaparse salvo que uno cubra exclusivamente recurrentes y el otro exclusivamente discrecionales. Un global se evalúa aparte y nunca se suma a los grupos. Copias/plantillas agregan definiciones independientes y rechazan conflictos; no reemplazan meses anteriores.
5. Recurrente significa vinculado a una ocurrencia confirmada M3; no se infiere de la naturaleza opcional ni del comercio. El resto se etiqueta discrecional/no recurrente, no como juicio sobre necesidad. El plan incorpora solo ocurrencias generadas activas o pagadas. Resta compromisos ya cubiertos antes de añadir capacidad de cada grupo; con global usa la capacidad del global. El margen no es saldo líquido. Pagos restantes son actuales, no una reconstrucción del estado histórico de una obligación.
6. Ingreso esperado no modifica el ledger. Con ancla se cuentan fechas efectivas del mes; dos veces al mes usa días configurados, ajustados al último día del mes. Sin ancla, semanal = 52/12, cada 14 días = 26/12 y custom = 365/(12×N), redondeando al centavo más cercano con BigInt. Meses parcialmente vigentes sin ancla usan el equivalente completo y son estimaciones, no prorrateos. Editar la fuente recalcula la proyección; no cambia ingresos registrados.
7. Ahorro real es exclusivamente transferencia designada que cruza entre débito/efectivo y ahorro/cajita: entrada suma, salida resta. Una transferencia ordinaria no cuenta automáticamente; entre dos cuentas de ahorro no vuelve a contar. Cada transferencia admite una designación. La reversión resta/suma en su propia fecha, conserva el evento y corrige la reserva vinculada. No confundir ahorro designado con ingreso menos gasto.
8. Meta porcentual aplica puntos base al ingreso ordinario neto positivo del mes, truncando al centavo; en el plan usa ingreso esperado claramente etiquetado. Sin ingreso/base positiva el porcentaje muestra «Sin base». Las referencias de mitad de mes truncan el centavo residual; son informativas.
9. Objetivos no crean activos. Una cuenta completa es exclusiva entre objetivos no archivados. Asignaciones nuevas/editadas no pueden superar el saldo confirmado. Retiros posteriores pueden dejar reservas solicitadas sin respaldo: progreso real se limita al saldo por prioridad, luego fecha/ID, y se advierte faltante. Pausados/completados conservan reserva; archivar libera su participación. Una reserva sin cuenta tiene progreso cero. No se puede cambiar cuenta/tipo de reserva con eventos vinculados. Retiro vinculado no puede superar su reserva; puede designarse sin objetivo si corresponde a otros fondos.
10. Patrimonio incluye solo cuentas confirmadas con apertura anterior o igual a la fecha consultada. Las cuentas posteriores/desconocidas producen aviso de cobertura parcial. Antes del primer registro no hay saldo confirmado. Se reconstruyen partidas vigentes por fecha efectiva, no el conocimiento que el usuario tenía entonces. No se suman crédito disponible, ingreso esperado, metas ni devoluciones potenciales.
11. Registros `historicalInfo` son informativos, conservan categoría opcional y se muestran en tabla separada. Nunca afectan balances, presupuestos, ingreso real o ahorro. Hay servicio, esquema y respaldo; no se implementó importación bancaria/CSV ni datos reales. El registro ordinario M1 conserva categorías contables, incluida «Otros / Sin clasificar»; el lector analítico también conserva hechos sin categoría bajo «Sin categoría».
12. Filtros de fecha/cuenta afectan ingreso y ahorro; filtros de categoría/comercio/naturaleza/recurrencia afectan gasto. Información histórica se filtra por fecha/categoría/comercio (no tiene cuenta ni naturaleza). Presupuesto contra real y comparación mensual se etiquetan como meses completos. Devoluciones pendientes se agrupan por fecha de solicitud y saldo pendiente actual; confirmadas por fecha efectiva.
13. Todo dinero usa enteros seguros y sumas/intermedios BigInt. Porcentajes visuales extremos se limitan a ±100,000,000% con signo ≥/≤; esto no altera importes ni umbrales. No se agregaron dependencias ni cálculos monetarios flotantes.

## Estructura y arquitectura

- `src/domain/models.ts`: entidades M4.
- `src/domain/reporting.ts`: hechos asignados, filtros y agregados financieros.
- `src/domain/planning.ts`: presupuestos, frecuencia de ingreso, ahorro, reservas y patrimonio fechado.
- `src/domain/planningValidation.ts`: esquemas y referencias/invariantes M4.
- `src/application/planningService.ts`: operaciones atómicas; `services.ts` integra servicio, reversión y backups.
- `src/infrastructure/dexie.ts`: migración aditiva v4 y transacciones completas.
- `src/features/planning/`: formularios, vistas y resúmenes en español; `analysis/Analysis.tsx` consume lectores puros.
- `src/tests/planning.test.ts`: 38 pruebas M4, además de 94 regresiones previas.

React no calcula balances almacenados ni mantiene contadores de consumo. Las interfaces UnitOfWork permiten otro adaptador futuro; no hay implementación remota. Todas las operaciones financieras relacionadas se validan y escriben en una única transacción Dexie. La estrategia actual carga/valida/escribe el grafo completo, adecuada para este MVP; conviene medir y migrar a escrituras incrementales antes de historiales grandes.

## Migración y respaldo

Dexie v4 conserva definiciones v1/v2/v3 y agrega `budgets`, `budgetTemplates`, `expectedIncome`, `savingsTargets`, `goals`, `savingsEvents`, `historicalInfo`. IDs, cuentas, partidas y tablas anteriores permanecen; las tablas nuevas empiezan vacías. La identidad `finanzas-real-v1` / `finanzas-demo-v1` no cambia: el sufijo no es la versión del esquema.

Exportación formato 4. Importación normaliza 1→2→3→4 con tablas vacías y metadatos de tarjetas heredadas cuando aplica, valida el grafo y después reemplaza atómicamente. Se rechazan versiones desconocidas, referencias rotas incluso en presupuestos archivados, asignaciones incompatibles y eventos duplicados. Exportar antes de restaurar; no borrar datos del sitio para actualizar la PWA.

## Verificación

132 pruebas: 34 M1, 28 M2, 32 M3 y 38 M4. Incluyen los 26 escenarios solicitados, umbrales exactos, copia/plantillas, preservación histórica, grupo padre/hijo, conflicto de categorías, MSI/pagos, gasto compartido/cobro, devoluciones, ingresos previstos, frecuencia semimensual, ahorro/retiro/reversión, reservas sin doble respaldo, reconstrucción patrimonial, información sin categoría, backups y migración desde una base Dexie v3 real. Fallos de almacenamiento inyectados prueban rollback de transferencia/evento/reserva. Consultar TEST_RESULTS.md para el resultado final de lint, typecheck y build.

Navegador de producción, demo exclusivamente: actualización M3→M4 preservó datos previos; creación de presupuesto con exceso visible, fuente semimensual (20,000 esperado frente a 12,000 real), objetivo con reserva parcial, meta mensual y designación de transferencia existente. Recarga conserva ahorro 1,500 y reserva 3,500. Análisis por tarjeta muestra gasto personal 400, compuesto de 300 personal compartido y 100 MSI, sin el pago de 6,000. Vista patrimonial carga los pasivos y cuenta por cobrar. Pantalla 390×844 inspeccionada; análisis sin desbordamiento horizontal de página; consola sin errores en los flujos inspeccionados. Se volvió al perfil real vacío y se retiró la dimensión de prueba. No se introdujo información real.

## Aceptación manual restante

- [x] Crear presupuesto, verificar consumo/exceso y guardado en demo.
- [x] Crear ingreso esperado y comprobar separación de ingreso real.
- [x] Crear objetivo, designar transferencia y comprobar persistencia tras recarga.
- [x] Filtrar análisis por tarjeta y comprobar MSI/parte personal sin duplicar pagos.
- [x] Inspeccionar 390px y navegación móvil; consultar patrimonio.
- [ ] En iPhone físico: instalación, teclado monetario/fechas, VoiceOver, áreas seguras y funcionamiento sin red tras primera carga.
- [ ] Repetir en los navegadores objetivo la navegación de meses/rangos históricos, incluyendo fecha previa a la apertura. El cálculo está cubierto automáticamente; la interacción con selector nativo de fecha requiere aceptación manual adicional.
- [ ] Exportar/importar desde UI un respaldo de demo y revisar todos los módulos. Round trip, migraciones y reemplazo fallido están probados automáticamente.
- [ ] Aceptación integral M5: actualización PWA con datos, offline/reload, restore entre dispositivos y publicación solo si se solicita.

## Límites y pasos siguientes

- Sin sincronización, bancos, intereses automáticos, reparto de nómina, inversiones, importación de datos personales ni rollover.
- Hereda restricciones M3: no dividir MSI ni solicitar devolución de compras compartidas/reclasificadas; correcciones de planes MSI requieren calendario explícito y auditado.
- Historial de planeación esperado se recalcula con configuración actual; los presupuestos de cada mes, auditoría y movimientos reales sí se conservan. No hay proyecciones financieras avanzadas.
- El navegador puede borrar almacenamiento; IndexedDB y JSON no están cifrados. Respaldar fuera del repositorio.
- Build puede advertir un chunk principal mayor a 500 kB; no impide ejecución. Carga diferida de tarjetas, obligaciones, planeación y gráficos ya implementada. Optimización adicional y rendimiento con grandes historiales son siguientes tareas, no reducción de validaciones.
- Próximo hito recomendado: M5, aceptación real en dispositivos y restauración/offline completa antes de publicar. No se inició automáticamente.
