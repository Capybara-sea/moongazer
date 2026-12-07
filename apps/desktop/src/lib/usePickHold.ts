// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useRef, useState } from "react"
import { motionAllowed } from "./motion"

/** Long enough to see the picked option's tick drawn (heroui-overrides.css). */
const HOLD_MS = 250

/**
 * A select list that stays open a moment after a pick, so the tick is seen
 * drawn; closed any other way, or with motion off, it closes at once. Spread
 * `isOpen` and `onOpenChange` on the Select and call `pick` in its onChange,
 * which React Aria calls before it closes the list.
 */
export function usePickHold() {
  const [isOpen, setOpen] = useState(false)
  const picked = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const onOpenChange = (open: boolean) => {
    clearTimeout(timer.current)
    const hold = !open && picked.current && motionAllowed()
    picked.current = false
    if (hold) timer.current = window.setTimeout(() => setOpen(false), HOLD_MS)
    else setOpen(open)
  }
  const pick = () => {
    picked.current = true
  }
  return { isOpen, onOpenChange, pick }
}
