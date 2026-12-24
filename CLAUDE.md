# Tindahan POS: notes for Claude sessions

Offline-first POS and inventory PWA for small PH stores (sari-sari stores) and, in Expert mode, eateries and food stalls. Repo: `mikesaraus/tinda`, live at https://mikesaraus.github.io/tinda/. Many owners are older and not comfortable with technology.

**Read `docs/PLAN.md` first.** It has the decisions, the current status, and the roadmap. Update its Status section when you finish a piece of work.

## Stack
React 19 + Vite + TypeScript, Tailwind v4, Dexie (IndexedDB), vite-plugin-pwa, react-i18next, HashRouter (so it works on GitHub Pages).

## Commands
- `npm run dev`: dev server
- `npm run build`: type-check and build (must pass before you finish)
- `npm run preview`: serve the production build at :4173 (use this to test PWA/offline)
- `npm run lint`: oxlint, keep it at 0 warnings (component files export only components; hooks and helpers go in `src/lib/`)
- `npm run test:e2e`: build, then run the Playwright tests in `e2e/` on a phone-sized screen (add a test for each new flow)
- `npm run icons`: regenerate the PNG app icons from `public/favicon.svg` (commit the results)

## Conventions (keep these)
- **Money is integer centavos** everywhere. Format it with `peso()` and parse it with `toCentavos()` (`src/lib/money.ts`).
- **Stock is counted in the base unit.** `units[0]` is always the base unit (factor 1).
- All DB writes go through `src/lib/actions.ts` (products, sales, returns, utang, cash, staff), `src/lib/inventory.ts` (stock, counts, suppliers, purchase orders) or `src/lib/backup.ts` (backup, import), inside Dexie transactions. Actions that change stock or money return an `Undo`.
- Every table row has a UUID `id` and `updatedAt`, so cloud sync can be added later.
- **All UI text goes in `src/i18n/en.ts`**, with the same key in `src/i18n/fil.ts` (the build fails if one is missing). Never hard-code strings in components.
- **Colors come from the tokens in `src/index.css`** (`bg-surface`, `text-muted`, `text-brand-ink`…), so dark mode keeps working. Icons are from `lucide-react`, not emoji.
- **Elder-friendly UI:** use the `Button` / `Page` / `Modal` / `AmountPad` components in `src/components/ui.tsx`. Keep tap targets at least 56px with an icon plus a text label on each. Show an Undo toast (`useToast` from `src/lib/toast.ts`) instead of an "Are you sure?" dialog. No hidden menus and no swipe-only actions.
- Simple mode stays minimal. New power features go behind `advanced` from `useSettings()`.
- Owner-only screens are wrapped in `PinGate`.
