# SchoolLedger design system

## Reference and local assets

- Selected source: https://demo.tailadmin.com/finance (selected by the user, November 24, 2026).
- Reference patterns: persistent sidebar, separated search header, primary balance panel, supporting KPI cards, cashflow chart, category breakdown and recent transactions.
- Local preview: `design/tailadmin-school.html`, `design/tailadmin-school.css`, `design/tailadmin-school.js`, relative to the repository root.
- Recreate the design language through project-owned components. No TailAdmin source, logos or paid assets are included. Exact vendor fidelity would require inspecting the licensed template the user supplies.

## Tokens

| Token | Light value | Dark value |
|---|---|---|
| Primary | `#465fff` | `#8098ff` |
| Primary subtle | `#eef2ff` | `#252e50` |
| Page | `#f9fafb` | `#101828` |
| Surface | `#ffffff` | `#182230` |
| Primary text | `#101828` | `#f2f4f7` |
| Secondary text | `#667085` | `#aeb7c5` |
| Border | `#e4e7ec` | `#344054` |
| Success text / surface | `#027a48` / `#ecfdf3` | `#75e0a7` / `#163b30` |
| Attention text / surface | `#b54708` / `#fffaeb` | `#fec84b` / `#47351b` |

Font: Outfit with system sans-serif fallback. In Next.js, load through the framework font mechanism where supported; avoid a runtime CSS network dependency. Body 16px, controls and labels 14px, secondary metadata 12–13px, page heading 30px, section heading 18px, metrics 27–40px. Use tabular numerals for money and right-align financial table columns.

Spacing: 4px base, 24px between major panels, 24px card padding, 30px desktop page padding. Cards use 16px radii; controls 8px; avatars round. Borders are 1px. Shadows are subtle, not floating decorative layers.

## Shell and composition

- Desktop sidebar 268px; header about 82px. Workspace content has a maximum width of 1700px.
- Above 1250px: primary fee collection panel next to a 2×2 metric grid. Chart and method breakdown use roughly 1.8:1 columns.
- At 1000px and below, use a toggleable navigation drawer. Keep its expanded state accurate, and implement proper focus handling in production.
- At 700px and below, stack charts and primary panels, retain 2-column summary metrics if labels fit, and wrap header actions.
- Dense data tables retain horizontal scrolling with headers and student identifiers intact. Do not shrink text to force all columns onto a phone.
- One prominent primary action: Record payment. Export is secondary. Search, filters, period selection and row details must either work or explain their preview status.

## Domain patterns

Student tables show identity and admission ID, class, net billed, paid/allocated amount, balance, labeled settlement status and statement action. Link guardians separately and preserve enrollment history. A guardian may have multiple students.

Statements separate charges, discounts/credits, payments, allocations and corrections, each with date and reference. The example preview has only summary balances and must not be treated as a complete financial statement.

Charts show currency, a defined period, labeled axes and an accessible text description. Keep series colors stable. Use blue for collections and related shades for payment methods; reserve success and attention colors for named status. Derive chart values and totals from the same dataset.

Keep payment posting transactional and duplicate-safe, use precise money storage, and record corrections through auditable adjustments or reversals. The UI must never imply a payment succeeded before server confirmation.
