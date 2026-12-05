# UI / UX

## M4 vigente — 2026-12-04

M4 agrega rutas de presupuestos, objetivos, plan y patrimonio; selector mensual, filtros por rango, modales de validación, tablas numéricas junto a gráfica responsive, avisos de exceso/cobertura y enlaces desde Inicio/Más. UI española, descripciones/naturaleza opcionales. Inspección a 390×844 y escritorio; iPhone físico pendiente. Reglas y aceptación en M4_DELIVERY.md.

Las especificaciones originales siguientes se conservan; esta nota y las ampliaciones aprobadas describen el estado actual.
Spanish, MXN es-MX, mobile-first. Clean fintech design: neutral surfaces, emerald accent, restrained red for liabilities/warnings, readable contrast, light/dark theme optional. Responsive desktop sidebar and mobile bottom navigation: Inicio, Movimientos, Registrar (+), Análisis, Más. Respect safe areas; accessible labels, keyboard focus, 44px touch targets; no reliance on color alone.
## Screens
- Inicio: net worth, liquid assets, debt, receivables, unearmarked cash, monthly income/allocated expenses, upcoming due dates, budgets and goals. Clearly label partial/estimated data. Cards link to detail.
- Cuentas: institution groups, individual leaf balances, last reconciliation, add/edit/archive, transfer, reconcile with delta preview.
- Tarjetas: debt, limit, reported vs estimated available, statement payment due and remaining, next cutoff, MSI progress and future calendar; pay card action. Statement setup wizard.
- Registrar: amount first; type, account, category, date default today; optional description/nature; MSI toggle with count and preview; contextual fields for transfers, loans, refunds. Recent accounts/categories; confirm and show success only after commit. Aim for <15 seconds for normal expense.
- Movimientos: list, filters, search, details, edit/reverse; distinguish pending plans from actual.
- Gastos fijos: monthly equivalent, calendar, upcoming, confirm/skip/link existing movement.
- Préstamos: me deben / debo, person detail, history, abono.
- Análisis: month selector, category chart, subcategory drilldown, optional nature and account filters, separate allocated expenses vs cash flow.
- Presupuestos: overall/category limits, consumed/remaining, warnings, copy previous month.
- Objetivos: progress, target, contributions, linked savings, no automatic transfers.
- Configuración: categories, backup/restore, demo mode, account management.
## Initial categories (editable)
Hogar: renta, muebles, decoración, mantenimiento; Servicios: agua, luz, gas, internet, telefonía; Alimentación: despensa, restaurantes, delivery, snacks; Transporte: gasolina, Uber, estacionamiento, mantenimiento; Salud: consultas, medicamentos, estudios, dentista; Fitness: gimnasio, suplementos, equipo; Compras personales: ropa, tecnología, higiene, accesorios; Entretenimiento y hobbies: videojuegos, Pokémon TCG, coleccionables, cine; Mascotas: alimento, veterinario, acuarios, accesorios; Suscripciones: streaming, software, apps; Educación: cursos, certificaciones, libros; Viajes: vuelos, hospedaje, actividades; Familia y regalos: regalos, apoyos, celebraciones; Proyectos personales: desarrollo, arte, herramientas; Seguros: auto, vida, médicos; Gastos financieros: intereses, comisiones, impuestos; Otros: sin clasificar. Income: nómina, bono, intereses, ventas, otros. Nature optional: necesidad, compromiso, deseo, desarrollo personal, generación de ingresos. Recurrence is separate from category; avoid classifying one expense twice. Seed categories only, not balances.

