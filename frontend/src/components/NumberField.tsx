import { useEffect, useState } from 'react'

interface NumberFieldProps {
  value: number
  min: number
  max: number
  step?: number
  integer?: boolean
  onChange: (value: number) => void
  className?: string
  'aria-label'?: string
}

function clampValue(raw: number, min: number, max: number, integer: boolean): number {
  const clamped = Math.min(max, Math.max(min, raw))
  return integer ? Math.round(clamped) : clamped
}

/**
 * Numeric input that lets the user clear and retype freely, committing a
 * clamped value only on blur or Enter.
 */
export default function NumberField({
  value,
  min,
  max,
  step,
  integer = false,
  onChange,
  className,
  'aria-label': ariaLabel,
}: NumberFieldProps) {
  const [text, setText] = useState(String(value))

  useEffect(() => {
    setText(String(integer ? Math.round(value) : value))
  }, [value, integer])

  const commit = () => {
    const parsed = Number(text)
    if (!Number.isFinite(parsed)) {
      setText(String(value))
      return
    }
    const next = clampValue(parsed, min, max, integer)
    onChange(next)
    setText(String(next))
  }

  return (
    <input
      type="number"
      className={className}
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        }
      }}
    />
  )
}
