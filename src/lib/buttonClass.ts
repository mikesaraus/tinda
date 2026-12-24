export type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'warning'
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-press active:bg-brand-press disabled:bg-sunken disabled:text-muted',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-sunken active:bg-sunken disabled:text-muted disabled:opacity-60',
  danger: 'bg-danger text-white hover:bg-danger-press active:bg-danger-press',
  warning: 'bg-accent text-[#14231c] hover:bg-accent-press active:bg-accent-press disabled:opacity-60',
  ghost: 'text-ink hover:bg-sunken active:bg-sunken',
}
/** The look of a Button, for links and file inputs that act like one. */
export const buttonClass = (variant: Variant = 'primary', className = '') =>
  `inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2 text-center font-bold leading-tight transition-colors ${variants[variant]} ${className}`
