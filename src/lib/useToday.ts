import { useEffect, useState } from 'react'
import { startOfDay } from './money'

/** The start of today. Changes at midnight, or when the app is opened again the next day, so "today" is never yesterday. */
export function useToday() {
  const [today, setToday] = useState(() => startOfDay())
  useEffect(() => {
    const check = () => setToday(startOfDay())
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [])
  return today
}
