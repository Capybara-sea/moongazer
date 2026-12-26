// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { text } from "@/i18n"
import { cn } from "@/lib/cn"

type Props = {
  shown: boolean
  /** Whose summary it is, for the screen reader to tell the buttons apart. */
  name: string
  onToggle: () => void
  className?: string
}

/** Shows a summary kept hidden because it may spoil the story, and hides it again. */
export function PeekButton({ shown, name, onToggle, className }: Props) {
  const word = shown ? text.collection.unpeek : text.collection.peek
  return (
    <button
      type="button"
      aria-label={`${word} ${name}`}
      onClick={onToggle}
      className={cn(
        "cursor-pointer whitespace-nowrap text-(--accent-text) text-[12px] hover:underline",
        className,
      )}
    >
      {word}
    </button>
  )
}
