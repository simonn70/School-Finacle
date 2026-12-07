---
name: school-finance-ui
description: Build and extend this school's Next.js financial management interface using its selected TailAdmin Finance reference and SchoolLedger visual system. Use for school finance dashboards, student records, fee tables, payment forms and statements in this project.
---

# School Finance UI

The user selected https://demo.tailadmin.com/finance as the design reference. Preserve its light sidebar and header, blue primary actions, bordered white cards, compact metrics, large collection chart, payment breakdown and structured transaction tables. Do not substitute the earlier emerald, ivory or midnight concepts.

Read [design-system.md](references/design-system.md) before implementing a new screen. The local visual reference is [tailadmin-school.html](../../tailadmin-school.html), with adjacent CSS and JavaScript. This is a custom implementation inspired by the selected reference, not a licensed copy of TailAdmin's template.

## Apply the reference

- Implement production screens in the user's full-stack Next.js application, with TypeScript and reusable components. The static preview establishes appearance and interactions; it is not the application backend.
- Reuse a shared app shell, heading, metric card, financial chart, status badge, searchable table, dialog and form controls. Keep route files thin and financial calculations on the server.
- TailAdmin's bank balances become fee collections; income becomes posted receipts; spending breakdown becomes payment methods or fee categories; transactions become student payments. Do not introduce expenses, payment cards or transfers unless the user adds those requirements.
- Use sample data only in explicitly labeled previews, fixtures or seed environments. Student details and financial information require authorization at each server entry point and data-access boundary.
- Keep net billed, allocated payments, outstanding, overdue and unallocated credit distinct. Do not call outstanding fees overdue without due-date evidence. Cash received during a period is not necessarily settlement of that period's bills.
- Read back the implemented screen at desktop and mobile sizes when browser tools are available. Check table scrolling, readable charts, dialog focus, keyboard controls, loading, empty, error and permission states. If browser inspection is unavailable, disclose that limit rather than claiming visual verification.

This skill guides this project's UI. It does not authorize publishing, purchasing TailAdmin, installing a global skill or sending notifications.
