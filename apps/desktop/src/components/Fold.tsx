// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type ReactNode, useEffect, useState } from "react"
import { motionAllowed } from "@/lib/motion"

/** How long a fold takes to close (controls.css), after which its content goes. */
const CLOSE_MS = 450

type Props = {
  open: boolean
  /** For the row's aria-controls. */
  id?: string
  className?: string
  children: ReactNode
}

/**
 * What a fold row opens: it slides to its height as its content fades in, and
 * back (controls.css; the row turns its arrow with the class mg-fold-arrow).
 * The content is there only while open or closing. Nothing in it may be glass
 * (RULES 5), as it fades.
 */
export function Fold({ open, id, className, children }: Props) {
  const [mounted, setMounted] = useState(open)
  // Opening, its rows come in with it rather than each rising (index.css).
  const [arriving, setArriving] = useState(false)
  if (open && !mounted) {
    setMounted(true)
    setArriving(true)
  }
  useEffect(() => {
    if (!arriving) return
    const timer = setTimeout(() => setArriving(false), CLOSE_MS)
    return () => clearTimeout(timer)
  }, [arriving])
  useEffect(() => {
    if (open || !mounted) return
    if (!motionAllowed()) {
      setMounted(false)
      return
    }
    const timer = setTimeout(() => setMounted(false), CLOSE_MS)
    return () => clearTimeout(timer)
  }, [open, mounted])
  return (
    <div id={id} data-open={open || undefined} className="mg-fold">
      <div className="mg-fold__inner">
        {mounted && (
          <div data-arriving={arriving || undefined} className={className}>
            {children}
          </div>
        )}
      </div>
    </div>
  )
}
