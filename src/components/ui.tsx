import type { Child } from 'hono/jsx/dom'
import type { JSX } from 'hono/jsx/jsx-runtime'

export function Button({ variant = 'primary', className = '', ...props }: JSX.IntrinsicElements['button'] & { variant?: 'primary' | 'sub' }) {
  const style = variant === 'primary' ? 'bg-amber-700 text-white' : 'border border-stone-300 bg-white'
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-4 py-2 font-bold disabled:opacity-50 ${style} ${className}`}
      {...props}
    />
  )
}

export function Card({ title, children }: { title: string; children: Child }) {
  return (
    <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      <h2 className="font-bold">{title}</h2>
      {children}
    </section>
  )
}

export function ErrorText({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-sm text-red-700">
      {message}
    </p>
  ) : null
}
