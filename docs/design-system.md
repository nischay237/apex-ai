# APEX AI — Design System

## Philosophy
**Less decoration, more information.** Every screen answers four questions immediately: where you are, what is running, what needs attention, and what action comes next.

## Color Tokens (`frontend/src/styles/tokens.css`)

| Role | Dark First (Default) | Light Mode | Usage |
| :--- | :--- | :--- | :--- |
| Primary Canvas | `#090B10` | `#F6F7F9` | Application viewport |
| Secondary Surface | `#0E1118` | `#FFFFFF` | Top bar, inputs, table headers |
| Sidebar | `#0B0E14` | `#FBFCFD` | Collapsible navigation rail (`240px` / `68px`) |
| Card Surface | `#11151D` | `#FFFFFF` | Panels, tables, dialogs |
| Elevated Surface | `#171C26` | `#F1F3F7` | Active nav, hover states, popovers |
| Primary Border | `#242B37` | `#DCE1EA` | Inputs, buttons, modals |
| Secondary Border | `#1D2430` | `#E7EBF2` | Card frames, row dividers |
| Primary Text | `#F3F5F8` | `#11151D` | Headings, values, primary copy |
| Secondary Text | `#929BAA` | `#515B6D` | Subtitles, labels |
| Muted Text | `#687384` | `#768196` | Metadata, timestamps, hints |
| Primary Accent | `#7C8CFF` | `#5263E8` | Active states, primary actions, graph edges |
| Success | `#35B779` | `#1C8C58` | Passed checks, healthy services |
| Warning | `#E8AC4D` | `#B87615` | Pending approvals, degraded health |
| Error | `#EF626C` | `#CF3642` | Failures, critical findings, destructive actions |
| Info | `#65A9F4` | `#2573CA` | Active runs, SSE status |

## Typography, Spacing & Motion
- **Font stack**: `Inter` / `Geist` for UI, `Geist Mono` for IDs, diffs, logs, metrics, and costs.
- **Scale**: Page title `24–26px`, Section title `16–18px`, Card title `13.5–15px`, Body `13px`, Metadata `11–12px`; `tabular-nums` on all metrics, costs, percentages, and durations.
- **Spacing**: Strict `4px` base grid (`4 / 8 / 12 / 16 / 20 / 24 / 32px`), `8–12px` card radius, `7–9px` buttons/inputs.
- **Accessibility**: Radix UI focus-trapped modals/drawers, semantic landmarks, `:focus-visible` outlines, WCAG 2.2 AA contrast, and `prefers-reduced-motion` support.
