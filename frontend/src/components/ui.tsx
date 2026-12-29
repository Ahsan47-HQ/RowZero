import { useEffect, useId, useRef, useState, type ReactNode, type InputHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, X } from 'lucide-react'
import { ApiError } from '../api/client'

export function BrandLogo() {
  return (
    <span className="logo" aria-label="RowZero" role="img">
      <img width="454" height="142" src="/brand/mark.svg" alt="" />
      <span aria-hidden>
        {[...'ROWZERO'].map((letter, i) => (
          <b key={i}>{letter}</b>
        ))}
      </span>
    </span>
  )
}
export function Zero({ large = false }: { large?: boolean }) {
  return (
    <svg aria-hidden className={large ? 'watermark' : 'zero'} viewBox="0 0 100 100" fill="currentColor">
      <path fillRule="evenodd" d="M50 5a43 46 30 1 1 -1 0ZM35 83C54 97 97 29 66 14C42 3 4 69 35 83Z" />
      <path d="M0 100 100 0" stroke="currentColor" strokeWidth="6" />
    </svg>
  )
}
export function Back({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="back" to={to}>
      <ArrowLeft />
      {children}
    </Link>
  )
}
export function Feedback({ error, success }: { error?: unknown; success?: string }) {
  if (error)
    return (
      <p className="warning" role="alert">
        {error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'}
      </p>
    )
  return success ? (
    <p role="status" className="success">
      {success}
    </p>
  ) : null
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="empty stack">
      <Zero />
      <h2>{title}</h2>
      {children}
    </section>
  )
}
export function Failure({ error, retry }: { error: unknown; retry?: () => unknown }) {
  return (
    <div className="empty stack">
      <Feedback error={error} />
      {retry && (
        <button className="outline" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}
export function Loading({ grid = false }: { grid?: boolean }) {
  return (
    <div role="status" className="loading">
      <span className="sr-only">Loading…</span>
      <div className="placeholder" />
      {grid && (
        <div className="grid-events">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="placeholder" />
          ))}
        </div>
      )}
    </div>
  )
}
export function Dialog({
  title,
  close,
  children,
  busy = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('input[type=search]')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-labelledby={id}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close()
      }}
    >
      <div className="stack dialog-content">
        <div className="spread">
          <h2 id={id}>{title}</h2>
          <button className="icon" disabled={busy} aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Field({
  label,
  type = 'text',
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const [show, set] = useState(false),
    id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : type}
          aria-describedby={hint ? id + '-hint' : undefined}
          {...props}
        />
        {type === 'password' && (
          <button
            type="button"
            className="icon reveal"
            aria-label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}
            onClick={() => set(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        )}
      </div>
      {hint && <small id={id + '-hint'}>{hint}</small>}
    </div>
  )
}
export function Options({ items }: { items: Record<string, string> }) {
  return Object.entries(items).map(([code, name]) => (
    <option value={code} key={code}>
      {name}
    </option>
  ))
}
export function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button className="primary" type="submit" disabled={busy}>
      {busy ? 'Working…' : children}
    </button>
  )
}
