// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { text } from "@/i18n"

const t = text.planner

/** A card's part in selecting several goals. */
export type Selection = { selected: boolean; toggle: () => void }

export function selectedLook(selection: Selection | undefined) {
  return selection?.selected && "border-accent"
}

/** Covers a card while goals are being selected, so a click anywhere on it picks it. */
export function SelectLayer({ name, selection }: { name: string; selection: Selection }) {
  return (
    <input
      type="checkbox"
      checked={selection.selected}
      onChange={selection.toggle}
      aria-label={t.select.goal(name)}
      className="absolute inset-0 size-full cursor-pointer appearance-none rounded-[inherit] focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2"
    />
  )
}
