// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Whether any of a column filter's picks fits; with none picked, everything does. */
export function fitsPicks<T>(picks: readonly T[], fits: (pick: T) => boolean): boolean {
  return picks.length === 0 || picks.some(fits)
}

/** The picks once `value` is pressed, in the options' order; every option picked is the same as none. */
export function togglePick<T>(options: readonly T[], picks: readonly T[], value: T): T[] {
  const next = options.filter(o => (o === value) !== picks.includes(o))
  return next.length === options.length ? [] : next
}
