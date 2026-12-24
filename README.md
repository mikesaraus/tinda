# Tindahan POS

A simple, offline-first point-of-sale and inventory app for small stores such as sari-sari stores, and (in Expert mode) eateries and food stalls with open dine-in orders. It's designed to be easy for anyone, including older owners who aren't comfortable with technology.

- **Works without internet.** All data lives on the device (IndexedDB via Dexie).
- **Installable** as an app on Android, iPhone, and desktop (PWA).
- **Free to host:** GitHub Pages or Cloudflare Pages. There's no server to run.

## Features
- **Sell:** tap product photos or scan a barcode (USB scanner or camera). Pick the unit (per pack or per piece/tingi), sell by weight or by peso amount, or use "Other amount". Bill buttons (₱20–₱1000) show the change (sukli) in big text.
- **Payments:** cash, GCash/Maya (shows your QR code), card, utang, or split between them. Discounts and printable or shareable receipts.
- **Utang ledger:** customer balances, payments, history, and SMS/share reminders.
- **Products:** photo from the camera, price, cost, bigger units (pack/case), item codes, expiry dates, and a starter list of 149 common products.
- **Inventory:** stock value, what to buy, suppliers, purchase orders, full stock counts, damaged/expired stock, and a history of every stock change.
- **Sales list:** find any sale, print its receipt again, return items, or cancel it.
- **Report:** sales and profit for any dates, best sellers, by category and by cashier, expenses, and the cash drawer with an end-of-day count.
- **Simple / Advanced / Expert mode.** Simple shows only the basics. Expert adds several open orders for eateries.
- **Owner PIN and staff names:** helpers can sell but can't edit products, see profit, or change settings.
- **Undo** after every sale, payment or stock change instead of "Are you sure?" popups.
- **English or Filipino, light or dark,** on phones, tablets and computers.
- **Backup:** save and restore a file, export sales and products to CSV (opens in Excel or Google Sheets), and import products from CSV.

## Develop
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs dist/
npm run preview    # test the production build (PWA/offline) at http://localhost:4173
```

## Deploy (free)
- **GitHub Pages:** push to `main`, then go to Settings → Pages → Source: GitHub Actions. `.github/workflows/deploy.yml` does the rest.
- **Cloudflare Pages:** connect the repo, set the build command to `npm run build` and the output folder to `dist`.

## Code map
- `src/lib/db.ts`: database schema. Money is stored in centavos. Every row has a UUID and `updatedAt`, so sync is ready.
- `src/lib/actions.ts`: products, sales, returns, utang, cash and staff.
- `src/lib/inventory.ts`: restock, stock counts, suppliers and purchase orders.
- `src/lib/backup.ts`: backup, restore, CSV export and import.
- `src/lib/settings.ts`: mode, PIN, theme, language, receipt and VAT settings (stored in localStorage).
- `src/i18n/en.ts` and `fil.ts`: **all UI text**, in English and Filipino.
- `src/index.css`: colors for light and dark, and print styles.
- `src/components/ui.tsx`: big-button design kit, number keypad, Undo toast, PIN gate.
- `src/pages/*`: screens. Inventory screens are in `src/pages/inventory/`.

The plan, decisions, and current status are in [docs/PLAN.md](docs/PLAN.md).

## Roadmap
- v1: Android app via Capacitor, Bluetooth receipt printer.
- v2: cloud sync, multiple devices and branches (Supabase + PowerSync), remote view for the owner, desktop app via Tauri.

_Printouts are not official receipts (BIR)._
