# AGENTS.md
## Mission
Build a Spanish-language personal finance PWA for Mexico. Read every specification in this directory before implementation. Work incrementally according to ROADMAP.md; deliver working vertical slices, not static mockups.
## Non-negotiable rules
- TypeScript strict; domain logic independent of React and persistence. No floating-point money arithmetic: integer MXN cents, checked safe integers; decimal arithmetic for rates.
- One canonical balanced ledger. All related writes atomic. Never duplicate expenses on card payment, transfer or installment billing. See BUSINESS_RULES.md.
- No real bank data, credentials, card numbers or statements in source, fixtures, logs or Git. Use synthetic fixtures only.
- Local-first MVP; repository interfaces must permit future remote adapter. No cloud setup or bank integration now.
- Run lint, typecheck, unit tests and production build before reporting completion. Add tests for every financial invariant. Do not silently change requirements; document assumptions and unresolved decisions.
- Inspect existing repo first; preserve existing work. If empty, scaffold. Maintain README with install, run, test, build, deployment and backup instructions. Update implementation checklist after each milestone.
