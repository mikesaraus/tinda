import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { SettingsProvider } from './components/SettingsProvider'
import { ReceiptHost } from './components/Receipt'
import { ToastProvider } from './components/ui'
import Home from './pages/Home'
import Sell from './pages/Sell'
import { UtangDetail, UtangList } from './pages/Utang'
import { ProductEdit, ProductList } from './pages/Products'

// Loaded when first opened, so the app starts fast on cheap phones. The service worker still saves them all for offline use.
const Report = lazy(() => import('./pages/Report'))
const Settings = lazy(() => import('./pages/Settings'))
const Sales = lazy(() => import('./pages/Sales'))
const Inventory = lazy(() => import('./pages/inventory/Inventory'))
const StockMoves = lazy(() => import('./pages/inventory/StockMoves'))
const StockCount = lazy(() => import('./pages/inventory/StockCount'))
const Suppliers = lazy(() => import('./pages/inventory/Suppliers'))
const PurchaseList = lazy(() => import('./pages/inventory/Purchases').then((m) => ({ default: m.PurchaseList })))
const PurchaseDetail = lazy(() => import('./pages/inventory/Purchases').then((m) => ({ default: m.PurchaseDetail })))

// HashRouter: works on GitHub Pages / any static host without server rewrites.
export default function App() {
  return (
    <SettingsProvider>
      <ToastProvider>
        <HashRouter>
          <Suspense fallback={<div className="min-h-screen" />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/sell" element={<Sell />} />
              <Route path="/sales" element={<Sales />} />
              <Route path="/utang" element={<UtangList />} />
              <Route path="/utang/:id" element={<UtangDetail />} />
              <Route path="/products" element={<ProductList />} />
              <Route path="/products/:id" element={<ProductEdit />} />
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/inventory/moves" element={<StockMoves />} />
              <Route path="/inventory/count" element={<StockCount />} />
              <Route path="/inventory/suppliers" element={<Suppliers />} />
              <Route path="/inventory/orders" element={<PurchaseList />} />
              <Route path="/inventory/orders/:id" element={<PurchaseDetail />} />
              <Route path="/report" element={<Report />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
        </HashRouter>
        <ReceiptHost />
      </ToastProvider>
    </SettingsProvider>
  )
}
