import { createContext, useContext } from 'react'
import type { LucideIcon } from 'lucide-react'

export type ToastUndo = () => unknown
/** One more button beside Undo, e.g. "Receipt". */
export interface ToastAction { label: string; icon?: LucideIcon; run: () => void }

/** Show a short message; pass `undo` to add a big Undo button (use this instead of "Are you sure?"). */
export const ToastContext = createContext<(message: string, undo?: ToastUndo, action?: ToastAction) => void>(() => {})
export const useToast = () => useContext(ToastContext)
