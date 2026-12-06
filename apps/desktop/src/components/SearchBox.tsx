// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Search, X } from "lucide-react"
import { useRef } from "react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

type Props = {
  value: string
  /** The placeholder, and the hidden label read out for the field. */
  label: string
  onChange: (value: string) => void
  /** The box's width, 180 px unless given. */
  className?: string
}

type Key = { key: string; preventDefault: () => void; stopPropagation: () => void }

/** Esc empties a box holding text and goes no further; on an empty box it passes on. */
export function clearOnEscape(value: string, onChange: (value: string) => void) {
  return (e: Key) => {
    if (e.key !== "Escape" || value === "") return
    e.preventDefault()
    e.stopPropagation()
    onChange("")
  }
}

/**
 * A search field with a clear button while it holds text. Esc clears it first, and only an
 * empty box lets Esc through, so in a dialog the second Esc closes it.
 */
export function SearchBox({ value, label, onChange, className }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <label
      className={cn(
        "mg-field flex h-9 w-[180px] items-center gap-2 rounded-[9px] border bg-(--field-background) px-2.5 text-[13px] text-muted",
        className,
      )}
    >
      <Search aria-hidden size={15} className="flex-none" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        value={value}
        placeholder={label}
        onChange={e => onChange(e.currentTarget.value)}
        onKeyDown={clearOnEscape(value, onChange)}
        className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value !== "" && (
        <button
          type="button"
          aria-label={text.filters.clearSearch}
          onClick={() => {
            onChange("")
            input.current?.focus()
          }}
          className="-mr-1 grid size-5 flex-none cursor-pointer place-items-center rounded-[6px] text-muted hover:bg-default hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus)"
        >
          <X aria-hidden size={13} />
        </button>
      )}
    </label>
  )
}
