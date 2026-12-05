# Finanzas · aplicación local M0–M4

M0–M4 implementados. La entrega actual incluye presupuestos, objetivos, planeación, análisis y patrimonio histórico. Consulta [M4_DELIVERY.md](M4_DELIVERY.md) para reglas, migraciones y aceptación; [M3_DELIVERY.md](M3_DELIVERY.md) conserva el detalle de obligaciones y recuperaciones.

Aplicación de finanzas personales para México, en español y MXN. React + TypeScript estricto + Vite + Tailwind + Dexie/IndexedDB + Recharts + Lucide + Vitest. Sin servidor, sincronización, conexiones bancarias ni distribución automática de nómina. Los ocho documentos originales y la ampliación aprobada [M2_REQUIREMENTS.md](M2_REQUIREMENTS.md) son la fuente de requisitos.

## Requisitos e instalación

Node.js **22.12 o posterior** (verificado con 24.22.3), pnpm **11.25.0**. Instala pnpm desde su distribución oficial si no está disponible. Las versiones directas están fijadas; `pnpm-lock.yaml` fija el árbol completo. TypeScript 6.0.3 mantiene compatibilidad con typescript-eslint; TypeScript 7 requiere una futura actualización coordinada.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abre la URL local que imprime Vite (habitualmente `http://127.0.0.1:5173`). La aplicación empieza sin cuentas ni saldos ficticios. Ve a **Cuentas → Agregar cuenta**, confirma un saldo inicial y registra un gasto, ingreso, interés o transferencia. Desde **Configuración**, puedes abrir una demostración aislada con datos sintéticos.

En el entorno Codex usado para crear este proyecto, `node` está disponible pero `npm`/`pnpm` no figuran en PATH. Se usó el CLI pnpm incluido en el runtime:

```powershell
$pnpmCli = Join-Path (Split-Path (Split-Path (Get-Command node).Source)) 'node_modules/pnpm/bin/pnpm.cjs'
node $pnpmCli dev
```

Ese recurso es específico del entorno; en una instalación normal utiliza `pnpm` directamente. Si el sandbox impide al navegador acceder al servidor, ejecuta el servidor desde tu terminal local.

**No abras `index.html` directamente con `file://`.** Es la entrada de Vite y necesita el servidor para transformar TypeScript y resolver módulos. Para ver producción, ejecuta `pnpm build` y `pnpm preview --port 4173`, luego abre [la vista local](http://127.0.0.1:4173/). Si hay una versión anterior en caché, guarda los formularios y pulsa **Actualizar ahora** cuando aparezca el aviso; no borres los datos del sitio.

## Verificación y producción

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

`pnpm test:watch` ejecuta pruebas durante desarrollo. Las pruebas usan exclusivamente datos sintéticos y bases IndexedDB temporales con fake-indexeddb. El resultado de producción se guarda en `dist/`. Consulta [TEST_RESULTS.md](TEST_RESULTS.md) para el alcance real de la verificación.

## Funcionalidades de esta entrega

- Inicio con patrimonio, activos líquidos, saldos pendientes, ingresos, gastos y flujo externo del mes; avisos de fechas iniciales mixtas.
- Cuentas de débito, ahorro, efectivo y cajitas; institución opcional, saldo/fecha inicial, confirmación posterior, historial, cambio de nombre, archivo y reactivación.
- Categorías iniciales jerárquicas editables; altas de categorías y subcategorías.
- Gastos, ingresos, intereses manuales y transferencias; descripción y naturaleza opcionales, validación de fechas/importes y prevención de duplicados.
- Movimientos con búsqueda/filtros, detalle de partidas y reversión auditada. Para corregir, revierte y registra el movimiento correcto.
- Conciliación con saldo esperado/observado, diferencia previa, comprobación de cambios concurrentes y ajuste patrimonial separado del gasto/ingreso.
- Resumen básico mensual por categoría y flujo externo, sin duplicar transferencias.
- Respaldo JSON versionado, validación estricta, vista previa y reemplazo atómico con confirmación.
- Demostración en una base independiente; PWA con iconos, manifiesto, caché del shell y actualización voluntaria.
- Tarjetas con configuración, apertura revisable, desglose opcional, bloqueo/cancelación/archivo sin eliminar deuda y conciliación.
- Estados históricos versionados, pagos pendientes/confirmados y asignaciones explícitas; pagos parciales, completos y saldos a favor.
- Compras normales y MSI, calendario exacto, planes existentes sin repetir deuda, facturación separada del pago y correcciones auditadas.
- Devoluciones vinculadas, recompensas, intereses/comisiones/impuestos; disponible bancario separado del calculado y agenda de pagos restantes.

- Obligaciones recurrentes con confirmación, préstamos/abonos, compras compartidas y recuperaciones pendientes/confirmadas.
- Presupuestos mensuales por grupos/global, plantillas, copia, umbrales y edición independiente por período.
- Ingreso esperado y plan mensual separados de ingreso real y flujo de deuda.
- Metas de ahorro, transferencias designadas y objetivos respaldados sin duplicar activos.
- Análisis por rango/categoría/comercio/cuenta, cuotas MSI, comparación y patrimonio reconstruido por fecha.

## Estructura

```text
src/
  domain/             modelos, centavos, fechas, ledger y validación del grafo
  application/        casos de uso, UnitOfWork, categorías y demo
  infrastructure/     esquema Dexie v4, migraciones desde v1/v2/v3 y repositorio atómico
  features/
    accounts/         cuentas, apertura y conciliación
    cards/            tarjetas, estados, pagos, MSI, créditos y agenda
    obligations/      recurrencias, préstamos, compras compartidas y devoluciones
    planning/         presupuestos, plan, ahorro, objetivos y patrimonio
    transactions/     registro, búsqueda, detalle y reversión
    dashboard/        panorama derivado del ledger
    analysis/         análisis filtrado, comparación, gráfica y tablas
    settings/         respaldo/restauración, demo y categorías
  shared/             controles accesibles reutilizables
  tests/              invariantes financieros y pruebas del repositorio
  App.tsx             rutas hash, navegación y actualización PWA
  main.tsx            composición de servicios y adaptador
public/               iconos PWA locales
```

## Integridad y arquitectura

Los saldos se derivan de partidas firmadas que suman cero por asiento. No hay un campo de saldo mutable independiente. Importes en centavos enteros seguros, sumas con intermediarios BigInt y formato sin conversión monetaria a punto flotante. Los gráficos reciben centavos; solo la geometría visual usa números del motor gráfico.

El dominio no depende de React, Dexie ni APIs de almacenamiento. La capa de aplicación valida y genera los asientos/auditoría. La UI nunca escribe a IndexedDB directamente. Un puerto UnitOfWork define lectura consistente, escritura serializada y reemplazo atómico. El adaptador local valida y persiste el grafo completo dentro de una transacción Dexie. Es una elección de simplicidad para M1; optimizar escrituras incrementales antes de operar con historiales muy grandes.

El esquema Dexie v4 es aditivo: ocho tablas M2, siete M3 y siete M4 sobre el ledger original. Preserva IDs y partidas. Los respaldos nuevos usan formato 4; se aceptan formatos 1, 2 y 3 mediante normalización y validación antes de reemplazo atómico. Versiones desconocidas se rechazan. Los nombres de las bases conservan el sufijo `-v1`: identidad estable, no versión del esquema.

No se registran movimientos antes de la apertura ni después de hoy. Una conciliación cierra las fechas hasta ese día inclusive para nuevas operaciones en esa cuenta; el ajuste no es un ingreso. El pago de tarjeta mueve activo y pasivo, nunca genera otro gasto. La compra MSI genera toda la deuda una vez; el análisis mensual reemplaza su gasto completo por las cuotas programadas.

Véase [DECISIONS.md](DECISIONS.md) para decisiones, inconsistencias y riesgos; [IMPLEMENTATION_CHECKLIST.md](IMPLEMENTATION_CHECKLIST.md) para avances y etapas siguientes. Referencias técnicas consultadas: [Vite](https://vite.dev/guide/) y [transacciones Dexie](https://dexie.org/docs/Dexie/Dexie.transaction()).

## Respaldo, recuperación y privacidad

1. En **Configuración → Exportar respaldo**, guarda el JSON en un lugar protegido.
2. Para recuperar, usa **Importar respaldo**, revisa los conteos y confirma el reemplazo. Exporta primero el estado actual.
3. La validación rechaza versiones incompatibles, registros incompletos, referencias rotas, IDs duplicados y asientos desbalanceados o inconsistentes; no se modifica la base ante errores.
4. Demo y datos reales están en `finanzas-demo-v1` y `finanzas-real-v1`. Un respaldo demo no puede importarse en modo real.
5. Solicita almacenamiento persistente desde Configuración. Es una petición de mejor esfuerzo; el navegador decide. El modo privado, el borrado de datos del sitio y el cambio de origen/puerto pueden ocultar o borrar datos. Los datos no viajan con el código al desplegarlo: exporta/importa para cambiar de origen.

La aplicación no cifra IndexedDB ni los respaldos. Usa la seguridad de tu dispositivo y protege los archivos exportados. No guardes respaldos, estados de cuenta, números de tarjeta, credenciales ni datos reales dentro del repositorio. No hay telemetría ni fuentes externas.

## Despliegue estático / GitHub Pages

No se ha publicado esta aplicación. GitHub Pages debe alojar **solo `dist/`**, nunca respaldos ni datos del navegador.

Para un repositorio `healthy-finances`, configura el prefijo antes de compilar:

```powershell
$env:VITE_BASE_PATH = '/healthy-finances/'
pnpm build
```

En macOS/Linux: `VITE_BASE_PATH=/healthy-finances/ pnpm build`. Para un dominio raíz usa `/` (predeterminado). Publica `dist/` mediante el flujo estático de GitHub Pages, con HTTPS. Las rutas usan hash (`#/cuentas`) y no necesitan reescrituras del servidor. El manifiesto y el service worker respetan el prefijo. Para volver al prefijo raíz en PowerShell: `Remove-Item Env:VITE_BASE_PATH` y recompila.

El service worker solo se genera en producción. Prueba con `pnpm build` + `pnpm preview`. Requiere HTTPS o localhost; la primera visita necesita conexión. Espera que termine el registro/caché inicial antes de desconectarte. Una versión nueva muestra un aviso: guarda tus formularios y pulsa **Actualizar ahora**. La actualización de código no elimina IndexedDB. Instala desde el menú del navegador; en iPhone usa Compartir → Agregar a pantalla de inicio según compatibilidad del navegador.

## Límites y siguientes pasos

M0–M4.5 están implementados. Quedan la aceptación integral M5, iPhone físico y eventual publicación; no se han realizado ni se inician automáticamente. No hay sincronización, bancos, importación automática, inversiones, cálculo automático de intereses ni reparto de nómina. Las correcciones MSI son explícitas y auditadas. M3 no permite dividir MSI ni devolver compras ya compartidas/reclasificadas. La reconstrucción histórica depende de aperturas y fechas efectivas disponibles; los planes esperados se recalculan con su configuración actual. Las operaciones anteriores a la apertura o dentro de fechas ya conciliadas se rechazan. Respaldo UI: máximo 20 MB. La auditoría local no es resistente a manipulación por quien controla el dispositivo. El build advierte un chunk principal mayor a 500 kB; su optimización y la medición con historiales grandes quedan para mantenimiento posterior.


## M4.5 — inicialización financiera JSON

Implementada utilidad avanzada **Configuración → Importar datos financieros**, exclusiva para un conjunto financiero vacío: selección/validación local, vista previa editable de apertura, confirmación de advertencias y commit atómico. No borra datos ni añade reset; exporta respaldo si ya tienes movimientos.

Contrato para preparar el archivo: [INITIALIZATION_SCHEMA.json](INITIALIZATION_SCHEMA.json), [initialization-example.json](initialization-example.json) y [FINANCIAL_IMPORT_SPEC.md](FINANCIAL_IMPORT_SPEC.md). El ejemplo es completamente sintético; no guardes archivos reales en este repositorio. Regenerar esquema: `node scripts/generate-initialization-schema.mjs`.

Se reutilizan servicios/ledger/repositorio. Historia informativa no modifica saldos; cuotas MSI históricas explícitas se asignan una sola vez; desconocidos permanecen visibles. Metadatos de instituciones/grupos/tasas/propósitos y lote se conservan en respaldo. Esquema IndexedDB v4 sin nuevas tablas. Respaldos anteriores siguen compatibles con esta versión; respaldos con inicialización requieren M4.5 o posterior.

