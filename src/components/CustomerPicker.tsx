import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Search, UserPlus } from 'lucide-react'
import { db, type Customer } from '../lib/db'
import { addCustomer } from '../lib/actions'
import { peso } from '../lib/money'
import { Button, SearchInput } from './ui'

/** Pick who owes, or add them by typing a new name. */
export function CustomerPicker({ busy, onPick }: { busy?: boolean; onPick: (c: Customer) => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const customers = useLiveQuery(() => db.customers.orderBy('name').filter((c) => !c.archived).toArray(), []) ?? []
  const q = search.trim().toLowerCase()
  const matches = customers.filter((c) => c.name.toLowerCase().includes(q))
  return (
    <>
      <SearchInput icon={Search} className="mb-2" placeholder={t('pay.customerSearch')} aria-label={t('pay.customerSearch')} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="mb-2 grid max-h-72 gap-2 overflow-y-auto">
        {matches.map((c) => (
          <Button key={c.id} variant="secondary" disabled={busy} className="!justify-between text-lg" onClick={() => onPick(c)}>
            <span className="min-w-0 break-words text-left">{c.name}</span><span className={c.balance > 0 ? 'text-danger-ink' : 'text-muted'}>{peso(c.balance)}</span>
          </Button>
        ))}
      </div>
      {q && !customers.some((c) => c.name.toLowerCase() === q) && (
        <Button variant="warning" disabled={busy} className="w-full text-lg" onClick={async () => onPick(await addCustomer(search))}>
          <UserPlus className="size-5" aria-hidden /> {t('pay.newCustomer', { name: search.trim() })}
        </Button>
      )}
      {!q && customers.length === 0 && <p className="text-muted">{t('pay.typeName')}</p>}
    </>
  )
}
