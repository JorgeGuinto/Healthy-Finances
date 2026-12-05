# Roadmap

## Estado actual — 2026-12-04

M0–M4.5 implementados. M4 amplía el producto según M4_REQUIREMENTS.md; M4_DELIVERY.md documenta funciones, reglas, migración, evidencia y límites. Pruebas automatizadas: 146. La aceptación manual pendiente no se marca realizada. M5 queda pendiente.

- **M0 completado:** inspección, stack, diseño, navegación, PWA, README y herramientas.
- **M1 completado:** dinero/fechas, ledger, repositorio atómico, cuentas/apertura, categorías, movimientos, conciliación y respaldo.
- **M2 implementado:** tarjetas, estados versionados, pagos, MSI, devoluciones y diferencias; 28 pruebas y verificaciones de navegador.
- **M3 implementado:** obligaciones recurrentes, confirmación, préstamos/abonos, compras compartidas y recuperaciones; 32 pruebas. Véase M3_DELIVERY.md.
- **M4 implementado:** presupuestos mensuales y plantillas, ingreso esperado, plan mensual, metas/objetivos, ahorro designado, análisis filtrado, patrimonio fechado y dashboard; 38 pruebas nuevas, migración v4, UI española responsive. Véase M4_DELIVERY.md.
- **M5 pendiente:** aceptación integral de escritorio/iPhone físico, restauración desde UI, actualización/offline/reload y despliegue si se solicita. Conservar las instrucciones de GitHub Pages en README. No declarar pruebas de dispositivo sin realizarlas.

Futuro: rendimientos, proyecciones, sincronización, imports e inversiones bajo requisitos separados. No distribución automática de nómina.

En cada hito: preservar requisitos, trabajar en segmentos funcionales, probar invariantes financieros y entregar archivos, resultados, decisiones y límites. No sustituir corrección contable por acabado visual.

## M4.5 — 2026-12-04

Implementada inicialización JSON ligera conforme a M4_5_REQUIREMENTS.md: formato único v1, validación/preview, saldos editables, confirmación y commit atómico en dataset vacío, IDs/lote, historia informativa y metadatos. Contrato y aceptación: FINANCIAL_IMPORT_SPEC.md. No merge, reset, adaptadores, datos reales ni despliegue. M5 continúa pendiente.

