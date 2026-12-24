# Sari-Sari POS: Recommendations & Build Plan

## Context
A simple, fast POS with full inventory for small PH sari-sari stores. Many owners are older women who aren't comfortable with technology. It has to work in a browser, as an installable PWA, and as native mobile and desktop apps, and it has to start as close to ₱0 as possible. The app is in English first, but it's designed for sari-sari realities.

## Decisions (confirmed)
- **MVP:** local-only, offline PWA. No backend, ₱0. Cloud sync comes in v2.
- **Framework:** React + Vite + TypeScript + Tailwind; Dexie (IndexedDB) for local data; `vite-plugin-pwa`; react-i18next.
- **Language:** English first, with every string going through i18n. Filipino was added on 2026-12-24.
- **Goal:** built for one family store first. Real-world feedback from that store drives what comes next.

## Status (updated 2026-12-24)
- ✅ **Big upgrade: new design, full inventory, more ways to sell (2026-12-24):**
  - **Design:** one set of color tokens in `src/index.css` with light, dark and "same as my device" themes. Deep green side rail on wide screens, bottom bar on phones, line icons (lucide) instead of emoji, Hanken Grotesk font shipped inside the app (chosen because its zeros have no slash, so prices read cleanly). The cart is drawn as a paper receipt. Still ≥56px targets with an icon and a label.
  - **Filipino:** full translation in `src/i18n/fil.ts`, chosen in Settings. TypeScript fails the build if a text is missing. **A native speaker should still read it through.**
  - **Selling (Advanced):** discounts (% or ₱, with Senior/PWD 20% as a quick pick), split payment, card, weighed products by weight or by peso amount ("₱50 of rice"), cashier names with their own PIN, receipts (58/80 mm print or share), F2 = search and F9 = pay on a keyboard.
  - **After the sale:** a Sales list with search, returns (full or part, back on the shelf or damaged), and Undo for cancelled sales. A sale with a return can't also be cancelled, or its stock would come back twice.
  - **Inventory (Advanced, owner only):** stock value at cost and at selling price, what to buy (from the last 30 days' sales, days to cover, and what is already on order), suppliers, purchase orders received in parts, full stock count that allows for sales made while counting, take out stock with a reason (damaged, expired, own use…), a stock card per product with the balance after each change, products that don't sell, item codes (SKU), newest-price or average costing.
  - **Data:** products can be imported from a CSV file with a preview and Undo. Backups now include the store settings (never the PINs), and restoring has Undo.
  - **Report:** choose any dates, sales by hour or day, by category, by cashier, discounts, returns, stock lost, VAT included, and an end-of-day drawer count that shows short or over.
  - **Helpers and discounts:** with an owner PIN set, helpers can give only the Senior/PWD discount; any other discount asks for the PIN.
  - **Bugs fixed:** a barcode scanned on a busy phone could lose its first digits and be saved as a wrong code (keys are now timed by when they were pressed); double taps could save a payment, stock change or return twice (`Button` now ignores taps while its `onClick` is still saving); a bigger unit without a price could be sold for ₱0; popups could be taller than the screen on Chrome before version 108; stock bought with drawer cash was counted against profit twice; helpers could see the profit on Home; scans made while products were loading were dropped; "today" didn't roll over at midnight; names starting with `=` could run as formulas in Excel.
  - **Database:** Dexie version 4 adds `refunds`, `suppliers`, `purchases`, `counts` and `staff`. All new fields on old tables are optional, and old backups still restore.
  - **Tests:** 81 e2e tests, including `logic.spec.ts` for the money, discount, reorder and CSV rules on their own.
  - **Not done, on purpose:** more than one device or branch (needs v2 cloud sync), batches with separate expiry dates, kitchen tickets, direct Bluetooth printing (printing goes through the browser's print window). Discounts and VAT are bookkeeping help, **not BIR-accredited**. Printing and the camera still need a test on real devices.
- ✅ **MVP done** (commit `0e182dc`): Home, Sell (photo grid, tingi units, Other amount, sukli bill buttons, cash/GCash/utang, Undo), Utang ledger (payments, manual utang, SMS/share reminder), Products (photo, units, restock, stock count, low stock), Report (periods, best sellers; Advanced: cash drawer, expenses, owner take, void), Settings (Simple/Advanced, PIN, GCash QR, JSON backup/restore, CSV export), GitHub Pages workflow.
- ✅ Verified: `npm run test:e2e` (Playwright, phone screen, in `e2e/`) passes 44/44 with 0 console errors. `npm run lint` has 0 warnings.
- ✅ **Gap fixes (on `main`, deployed):** #1 profit is honest when cost is missing; #2 negative stock is allowed and flagged; #3 edit/remove customers, restore removed products and customers; #4 PNG app icons (installable in Chrome). #5 e2e tests are in the repo, plus a fix for the Undo toast blocking the Pay bar; #6 lint at 0 warnings; #7 expiry dates and alerts; #8 opening cash.
- ✅ **Starter catalog (v1, 2026-12-07):** "Add common products" adds 149 common sari-sari products at stock 0, each with a price and a picture. Details are under v1 features below.
- ✅ **Barcode scanning (v1, 2026-12-07):** USB scanners, camera scanning, and remembering unknown codes. Details are under v1 features below.
- ✅ **Fixes (2026-12-07):** PINs that start with 0 now work; the PIN pad used to drop the leading 0. The PIN pad no longer jumps when the first digit is typed. The Products CSV now has one number per column and opens correctly in Excel.
- ✅ **Web app comfort (2026-12-07):**
  - **Screen size:** Settings has "Screen size" with Smaller (16px base), Medium (18px) and Larger (20px). **Defaults (changed 2026-12-07):** a new install starts at **Smaller** in **Simple** mode. A phone that saved settings before Screen size existed keeps Larger, the size it already knows (`loadSettings`). Everything is in rem, so the setting just sets the root font size (`applyTextSize` in `src/lib/settings.ts`, applied in `main.tsx` before the first paint). Each choice is drawn in its own size. Smaller stays at 16px so buttons are still 56px tall. Because Settings is behind the PIN, only the owner can change it.
  - **Type a quantity:** in the cart, the number between − and + is now a button (dashed box). Tapping it opens a "How many?" pad showing qty × price, so a bulk buy of 20 is one tap plus typing. It's a single tap, not a double tap (no hidden gestures). Typing 0 removes the line like − does, with no Undo toast, since the toast would sit under the open cart.
- ✅ **Tablet and desktop layout (2026-12-07):** one app that adapts to the screen, not a separate version. At 1024px and wider (landscape tablets, laptops, desktops), and the same as Tailwind's `lg:`:
  - **Sell:** the cart is a panel to the right of the products that is always open: rows with −, the quantity box and +, the total, Pay and Clear all. The phone cart bar and popup aren't used there. Fixed 2026-12-07: a long cart squeezed the panel's heading ("Table 3" was cut in half). `truncate` hides overflow, which lets a flex item shrink, so the heading, total and buttons are now `shrink-0` and only the item list scrolls. There's a test for it. `useWide()` (`src/lib/useWide.ts`) picks one or the other, so the cart is never in the page twice.
  - **Other pages:** `Page` takes a `wide` prop (`full` for Sell). Products and Utang lists use 2 columns (3 on very wide screens), Settings cards use 2 columns, and Report shows its numbers in 3 columns with the cash drawer beside the best sellers. Home shows the summary in 3 columns and the four tiles in one row. Forms and detail pages keep the phone width. The green header always spans the whole screen, and its contents line up with the page column.
  - **Unchanged:** phones and portrait tablets (portrait tablets just get more product columns). On a computer, the "desktop version" is the PWA installed from Chrome or Edge; Tauri stays in v2.
  - **Tests:** `e2e/wide.spec.ts` runs at 1280×800: selling from the side cart, and no page scrolling sideways.
- ✅ **Expert mode: several open orders (2026-12-07):** for eateries and food stalls with dine-in customers who pay later.
  - **Mode:** Settings has a third mode, **Expert** = everything in Advanced plus open orders (`expert` from `useSettings()`; `advanced` is true in both Advanced and Expert).
  - **Sell:** a row of order buttons ("Order 1 · ₱120", "Table 2 · ₱45") above the search. It wraps instead of scrolling sideways, so every order stays in view. It also stays pinned under the page header while you scroll the products (`top-[4.5rem]`, the header's height at every screen size), so you can switch orders from the bottom of the list. **+ New order** starts an empty order that is saved when its first item is added. **✏️ Rename** gives quick picks (Table 1–6, Take-out) or a typed name. Paying an order saves the sale and closes it; Undo voids the sale and reopens the order. **🗑 Close order** (it replaces Clear all in Expert) has Undo. New orders are named "Order N", using the lowest unused number.
  - **Saved carts:** carts are rows in a new `openOrders` table (Dexie v3, included in backups), so unpaid carts survive closing the app in **every** mode. Simple and Advanced use one order, as before. The active order id is in localStorage (`activeOrder`). Writes go through `editOrder` / `renameOrder` / `closeOrder` / `restoreOrder` / `payOrder` in `actions.ts`, one transaction per change, so fast taps never lose an item. `payOrder` saves the sale and closes the order in one transaction.
  - **Stock:** deducted only when an order is paid. The "Stock says only N" warning counts items across all open orders.
  - **Leaving Expert:** the order row still shows while more than one order is open, so an unpaid order is never hidden.
  - **Not done:** kitchen tickets or printing, splitting a bill, moving items between orders.
  - **Tests:** `e2e/orders.spec.ts` (two orders, rename, switch, survive a reload, pay one and Undo; Close order with Undo; the Simple cart survives a reload with no order buttons; the order row stays right under the header when scrolled to the bottom). The old-backup test also checks that selling works after restoring a backup without `openOrders`.
- ⏳ **Next (v1):** Capacitor Android app, Bluetooth receipt printer.
- ✅ **Starter catalog barcodes (2026-12-07):** 37 of the 149 starter products have barcodes from Open Food Facts. Details are under barcode scanning below.
- Not done yet: tested on a real low-end Android; usability test with an actual store owner; real-device check of the install prompt and home-screen icon (Android + iPhone).

## Known gaps / TODO (as of 2026-12-07)
**Must fix (affects correctness or trust):**
1. ✅ ~~**Profit is wrong in Simple mode.**~~ Fixed 2026-12-07: "Your cost (optional)" now shows in Simple mode (product form and Add stock). A cost of 0 now means "unknown", so profit only counts items that have a cost (`src/lib/profit.ts`). Home and Report show "—" when no item has a cost, and a note with the sales total that has no cost yet.
2. ✅ ~~**Stock can go negative with no warning.**~~ Fixed 2026-12-07. Decision: **allow and flag** (if the item is in the customer's hand, the count is what's wrong). The cart shows a non-blocking "Stock says only N" hint. In Products, items below 0 sort first with a red "Check count" badge, and the product page tells the owner to use Count stock.
3. ✅ ~~**No way to edit or delete a customer, and no way to restore a removed product.**~~ Fixed 2026-12-07. The customer page has an Edit button (name, phone, Remove customer). It is owner-only and asks for the PIN inside the modal (`PinPrompt`) if one is set. Remove is a soft delete (`customer.archived`, no schema change) with Undo. History and balance are kept; removed customers drop out of lists, the Sell customer picker and the totals. Products and Utang lists end with a "Removed (n)" button (`RemovedSection`, hidden when empty) that has a Restore button per item.
4. ✅ ~~**PWA icons.**~~ Fixed 2026-12-07: `npm run icons` (`@vite-pwa/assets-generator`, `pwa-assets.config.ts`) generates 64/192/512 PNGs, a maskable 512, a 180 apple-touch-icon and favicon.ico from `public/favicon.svg`. Maskable and Apple icons are padded onto the brand green, so there are no black corners. They are wired into the manifest and `index.html`, and Chrome reports 0 installability errors.

**Should do soon:**
5. ✅ ~~Commit the e2e test.~~ Done 2026-12-07: `npm run test:e2e` builds, then runs Playwright against the preview server on a Pixel 7 screen. There are 14 tests in `e2e/`: selling with sukli, Undo, Other amount, utang and payment, profit, negative stock, edit/remove/restore and the PIN prompt, installability and opening offline. Every test fails on any console error, and each one starts with an empty database. Writing the suite found a real bug: **the Undo toast covered the Pay and Save bars for up to 8 seconds**, so taps did nothing. The toast now sits above the bars and lets taps through (except Undo). There's a regression test for it. Not yet run in CI: the deploy workflow could run it before publishing.
6. ✅ ~~Fix the 8 oxlint warnings.~~ Done 2026-12-07; lint is at 0. Providers and hooks are split into separate files: `useSettings` is in `src/lib/settings.ts` with the provider in `components/SettingsProvider.tsx`, `useToast` is in `src/lib/toast.ts`, and `stockLabel` is in `src/lib/stock.ts`. The product form now mounts with its values instead of copying them in an effect. Other amount mounts only while open. Sell's memos get a stable empty list. The backup reminder is computed in Home's query. `Modal` now has `role="dialog"`. New e2e tests cover editing an existing product (stock added while editing is kept on Save) and Other amount starting empty (16 tests).
7. ✅ ~~Expiry dates and alerts.~~ Done 2026-12-07. Each product has one optional `expiry` date: the soonest date on the shelf. You set it in the product form, and Add stock can set it for the new stock. Both are Advanced only. Add stock keeps the soonest date, or takes the new date if the shelf was empty. Everyone sees the alerts: Home shows "N products expire within 7 days", which opens Products filtered to "Expiring" (soonest first), and rows say "Expires in 3 days" or "Expired Dec 5". Sold-out products don't warn. Expiry is also in the Products CSV (`src/lib/expiry.ts`). Also fixed: Save on the product form used to write back the old cost after Add stock changed it.
8. ✅ ~~Opening cash.~~ Done 2026-12-07 (opening cash only; an end-of-day count can come later). A new `cashDays` table holds one row per local date with the opening cash. It was added as Dexie version 2 and is included in backups; backups made before it still restore, and there's a test for that. In Advanced mode, the Report cash drawer for Today and Yesterday has an "Opening cash" button. Setting it adds an Opening cash row with Change and Undo, and the total becomes "Cash that should be in the drawer": opening + cash sales + utang collected − expenses − owner took. Multi-day periods don't show opening cash. Also fixed: the Undo toast was layered above modals, so a keypad or Pay button under it could trigger Undo by mistake. Modals now cover it.
9. Push to GitHub and deploy with the Pages workflow. Test on a real low-end Android, and run a usability test with the store owner. Since 2026-12-07 the workflow runs lint and the e2e tests first (also on pull requests), and deploys only if they pass. Failed runs upload Playwright traces. On 2026-12-07 the actions were moved to their Node 24 versions (checkout v7, setup-node v7, upload-artifact v7, upload-pages-artifact v5, deploy-pages v5). **Pushed and deployed 2026-12-07:** repo https://github.com/mikesaraus/tinda (public), live app https://mikesaraus.github.io/tinda/. **Renamed 2026-12-07** from `sari-sari-pos` to `tinda`, since Expert mode also serves eateries and food stalls. GitHub redirects the old repo URL, but the old Pages URL (`/sari-sari-pos/`) no longer works. Data is kept per site (`mikesaraus.github.io`), not per path, so the new link opens with the same products, sales and utang. A phone that installed the old link keeps running its cached copy but gets no updates: open the new link and install it again. The in-app name is still "Tindahan POS". The first CI run passed (23/23 e2e tests), then deployed. Still to do: test on a real phone and run the usability test with the owner.

**v1 features:** Capacitor Android app, ✅ barcode scanning (camera + USB), ✅ Filipino translation, ✅ starter product catalog, Bluetooth 58mm receipt printing.
- ✅ **Barcode scanning** (2026-12-07):
  - **Barcodes belong to a unit:** they are stored on `ProductUnit.barcodes`, so a pack's own barcode adds a pack. One code belongs to one unit: saving a code on one product takes it off any other (`saveProduct`, `assignBarcode`). Codes are digits only, and a 12-digit UPC-A is stored as the same 13-digit EAN-13 (`src/lib/barcode.ts`). This needed no schema change.
  - **On Sell:**
    - USB and Bluetooth scanners work for everyone, Simple mode included. They type fast and press Enter, which the app picks up when nothing else has focus, and scanning into the search box works too.
    - Advanced mode adds a "📷 Scan" button.
    - A known code adds its unit to the cart. An unknown code opens "New barcode: which product is this?": you pick the product (and the unit, if it has bigger units) once, and the code is remembered (with Undo). "Not in my list" opens a new product form with the barcode already filled in.
    - Scans are ignored for a moment while products are still loading, so a known code isn't mistaken for a new one.
  - **Product form:** each unit has a Barcode field with chips, typing, and 📷 Scan. It appears in Advanced mode, or in Simple mode when the product already has a barcode.
  - **Camera** (`src/lib/scanner.ts`, `components/BarcodeScanner.tsx`): uses the built-in `BarcodeDetector` (Chrome on Android). Otherwise it loads the `barcode-detector` ponyfill with the ZXing WebAssembly file shipped in the app, not from a CDN (versions pinned: barcode-detector 3.2.5, zxing-wasm 3.1.8). The 0.9 MB `.wasm` file is cached the first time it's used (Workbox runtime cache), so it isn't downloaded by every phone up front. The popup always has a "type the number under the barcode" box for when the camera can't read the code.
  - **CSV:** the Products CSV has Barcode and "Unit N barcode" columns, written as `="…"` so Excel keeps all 13 digits.
  - **Not done:**
    - **Barcodes for the other 112 starter products:** each store collects them as it sells, through "New barcode". Done so far (2026-12-07): `src/lib/catalogBarcodes.ts` maps 37 starter products to barcodes from Open Food Facts (ODbL; the credit is shown under the "Add common products" button). OFF's search API needs an account past page 1, so I streamed the full CSV export (1.5 GB, not saved) and kept the 9,626 products sold in the Philippines. Each candidate was checked by hand, and a code is kept only when brand, product, flavor and size all match and the check digit is valid. "Add common products" also fills barcodes on starter products the store already has, if they have none and the code isn't used by another product.
    - **Real-device test:** camera scanning still needs testing on a real Android phone and iPhone. The e2e tests cover USB scanning, the typed number, packs and moving a code, but not the live camera.
- ✅ **Starter catalog** (2026-12-07):
  - **Where:** an "Add common products" button appears on the empty Products page and in Settings. One tap adds 149 products at stock 0, and Undo removes them. It skips any name the store already has, including removed products.
  - **Prices:** 63 items use the official DTI SRP from the BNPC bulletin effective 11 May 2026 (DTI has frozen these prices until 31 Dec 2026). The other 86 aren't on the DTI list, so they use typical selling prices from the PinoyNegosyo.net "2026 Sari-Sari Store Price List". Each item records which source it came from (`source` in `src/lib/catalog.ts`). Cost is left empty, so profit stays honest.
  - **Pictures:** owner decision: simple drawn icons per kind of item (`src/lib/catalogIcons.ts`). They are stored as small SVG data URLs in `photo`, and the owner can replace them with a real photo. No brand photos: real packaging is copyrighted brand artwork, and the one free source (Open Food Facts, CC-BY-SA) has patchy PH coverage.
  - **"Not stocked yet":** starter items carry a `notStocked` flag, which the first restock, stock count or sale clears. Until then they don't count as "running low" (`isLow` in `src/lib/stock.ts`), show "Not stocked yet" with no red "Out" badge, and sort after real stock in Products and Sell.
  - **Bundle:** the catalog loads only when the button is tapped (about 5 KB gzipped, precached for offline).
  - **Fixed along the way:** `peso()` now shows centavos as 2 digits (₱21.50, not ₱21.5). Long product names were widening the Products list past the screen, which made phones zoom out and let list rows cover the Undo button. The Products and Utang lists now truncate or wrap long names, and an e2e test checks this.
  - **To update prices:** when DTI issues a new bulletin, edit `src/lib/catalog.ts` and the date in `products.starterHint` in `en.ts`.
**v2:** Supabase + PowerSync sync, login, multiple devices, remote owner view, Tauri desktop.

**Known limitations (OK for now):** the PIN is stored in plain localStorage and only keeps helpers out (it is not real security). Photos are stored as data URLs, so backups grow with the photo count. The main JS bundle is 151 KB gzipped (code-split later if needed). Starter catalog prices are a snapshot, and existing products are never updated by it.

## MVP build steps (done)
1. Scaffold a Vite React TS project with Tailwind, vite-plugin-pwa, Dexie, react-i18next, and React Router. Deploy to Cloudflare Pages or GitHub Pages.
2. Set up the Dexie schema with the tables in §6 (UUID ids, `updatedAt`).
3. **Sell screen:** photo grid with search, cart, an "Other amount" button, a sukli screen with bill buttons, and cash/GCash/utang payment options. Each sale deducts stock in base units.
4. **Utang screen:** customer list with balances, a payment entry form, and history.
5. **Paninda screen:** add/edit products, photo from the camera, units (pack → piece), restock entry, low-stock flag.
6. **Home:** benta/tubo/utang summary for today.
7. **Settings:** Simple/Advanced toggle, PIN/helper mode, backup to a JSON file and restore, CSV export.
8. Then wrap with Capacitor for Android.

## 1. Recommended stack (cheapest, current)

| Layer | Pick | Why |
|---|---|---|
| UI | **SvelteKit (static adapter)** or React + Vite, Tailwind | Small bundle for cheap Android phones. Both build to static files. |
| PWA | `vite-plugin-pwa` (Workbox) | Installable and works offline |
| Local DB (source of truth) | **SQLite WASM (OPFS)** via wa-sqlite, or **Dexie (IndexedDB)** | **Offline-first is a must.** PH signal and prepaid data are unreliable, and a sale should never wait on the internet. |
| Hosting | **Cloudflare Pages** (free) or GitHub Pages | Static and free. Cloudflare is faster in PH and lets you add Workers later. |
| Cloud sync/backup (phase 2) | **Supabase (Postgres + Auth)** + **PowerSync** (free tier) for offline sync. Alternative: **Firebase Firestore**, which has offline persistence built in. | Multi-device use, cloud backup, owner can check the store remotely |
| Mobile native | **Capacitor** (wraps the same web app) | Play Store costs $25 once. iOS is optional ($99/yr). |
| Desktop native | **Tauri 2** | Tiny installer, same codebase |
| Barcode | Phone camera via `BarcodeDetector` / ZXing. USB scanners just act as a keyboard. | |
| Receipt printer | 58mm Bluetooth ESC/POS. Web Bluetooth works on Android Chrome; use a Capacitor plugin for native. | Printing is optional; most stores don't give receipts. |

**About Google Sheets:** don't use it as the database. It has API rate limits, struggles with several devices writing at once, gets slow, and offers no real offline support. Use it as an **export or report target** instead ("Export to Google Sheets/Excel").
**About the free Postgres tiers:** Supabase pauses free projects after about a week with no activity. That's fine as long as the phone is the source of truth and the cloud only syncs and backs up.

**Phase 1 can have no backend at all:** a local-only PWA plus a backup file and Google Drive export costs ₱0 to run and has nothing to break.

## 2. Things the original idea is missing (sari-sari specific)
1. **Utang / listahan (credit ledger).** This is the most important feature after selling: per-customer balance, partial payments, history, and an optional SMS/Messenger reminder.
2. **Tingi / unit conversion.** Buy by the case, sell by the pack or piece (cigarettes per stick, 3-in-1 coffee, shampoo sachets). Each product needs multiple units, each with its own price, and stock is counted in the smallest unit.
3. **Picture-first product grid.** Tap a photo instead of typing. Owners can take their own photos. Add favorites and best-sellers.
4. **Sukli calculator.** Big bill buttons (₱20/50/100/200/500/1000) that show the change in large text.
5. **"Other amount" button** for items that have no barcode or aren't in the list.
6. **GCash/Maya.** Record the payment method and show the owner's QR code on screen.
7. **E-load, bills payment, and ice/water refills** as their own categories.
8. **Restock (pamimili).** Record purchases from Puregold or the supplier with a cost price, which feeds automatic profit (tubo) tracking.
9. **Alerts:** low stock ("Paubos na") and expiry dates.
10. **Cash drawer:** opening cash, expenses, and **"kinuha ng may-ari"** (money the owner takes out for the household) so profit stays accurate.
11. **One home-screen summary:** "Benta ngayon / Tubo ngayon / Utang na di pa bayad".
12. **Helper mode:** a PIN, and a family helper (bantay) can sell but can't edit prices or delete anything.
13. **Backup safety.** A lost or broken phone means lost records, so add automatic backup reminders.
14. **Starter catalog** of common PH products (names, sizes, typical prices, barcodes) so setup takes minutes. Use product names only, not brand logos or artwork. ✅ Done 2026-12-07 (no barcodes yet; add them with barcode scanning).
15. **Language.** Make it English-first but i18n-ready, and **add Filipino/Taglish early.** Older owners will respond much better to it. Bisaya can come later.
16. **Legal:** Label printouts "Not an official receipt". BIR-accredited POS/CAS is a separate, heavy process, so avoid it for now. Customer names in the utang ledger fall under the Data Privacy Act, so keep them local and private.

## 3. Simple vs Advanced mode (good idea, keep it)
- **Simple (default):** Sell, Utang, Paninda (stock), Benta Ngayon. No more than 4 big tiles.
- **Advanced:** Units/conversions, suppliers, cost and margins, reports, users and permissions, categories, CSV import.
- Design rules for older users: base text of 18–20px or more, buttons at least 56px, icon plus a text label on every button, high contrast, no swipe-only or long-press actions, no hidden hamburger menus, **Undo instead of scary confirmation dialogs**, one task per screen, and ₱ amounts always large.
- Test with 3–5 real owners before building more features.

## 4. Competitors to know and beat on simplicity
Loyverse (free, full-featured but complex), Packworks Sari IQ, GrowSari, Utang/listahan apps. Your edge: Tagalog, utang + tingi built in, works offline on cheap phones, and dead-simple design.

## 5. Phased roadmap
- **MVP (local-only PWA):** product grid with photos, cart, sukli, utang ledger, stock deduction, tingi units, restock, daily summary, simple/advanced toggle, backup/export.
- **v1:** Capacitor Android app, barcode scanning, Bluetooth printing, Filipino language, starter catalog.
- **v2:** Supabase + PowerSync sync, account login, multiple devices, remote view for the owner (or their kids in Manila or abroad), Tauri desktop.
- **v3:** reports, supplier management, possible monetization (free core plus paid cloud backup/multi-store).

## 6. Data model (core tables)
products, product_units (name, factor_to_base, price), stock_movements (sale/restock/adjust/spoilage, qty in base unit), sales, sale_items, payments (cash/gcash/utang), customers, utang_entries, expenses, cash_sessions, settings. Use UUIDs and `updated_at` columns everywhere so sync can be added later.

## Verification
- Run Lighthouse PWA checks, and turn on airplane mode mid-sale to confirm checkout still works offline.
- Test on a low-end Android (2–3GB RAM): a sale should complete in 3 taps or fewer for a top item, and the page should load in under 2s.
- Usability test with older owners: can they make a sale and record utang without help?
