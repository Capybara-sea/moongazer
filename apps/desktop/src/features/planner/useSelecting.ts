// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useRef, useState } from "react"
import type { Card, Plan } from "@/domain/plan"
import { moveShownGoal } from "@/domain/planEdits"
import { motionAllowed } from "@/lib/motion"
import { useDragOrder } from "@/lib/useDragOrder"
import { usePlannerStore } from "@/stores/plannerStore"

const BAR_OUT_MS = 150

/**
 * Selecting several goals of an account's plan, and the order of the cards not
 * completed, which the bar for it needs: as it comes and goes, the cards slide
 * to make room.
 */
export function useSelecting(uid: number | null, plan: Plan, cards: readonly Card[]) {
  const drag = useDragOrder((from, to) => {
    const shown = cards.filter(card => !card.done).map(card => card.goal.id)
    usePlannerStore.getState().change(p => moveShownGoal(p, shown, from, to))
  })
  const bar = useRef<HTMLElement>(null)
  const [state, setState] = useState<{ uid: number | null; ids: ReadonlySet<string> } | null>(null)
  /** Undefined while none are being selected. */
  const selected = useMemo(() => {
    if (!state || state.uid !== uid || plan.goals.length === 0) return undefined
    // Without those deleted since.
    return new Set(plan.goals.flatMap(({ id }) => (state.ids.has(id) ? [id] : [])))
  }, [state, uid, plan.goals])
  return useMemo(() => {
    const select = (ids: ReadonlySet<string>) => setState({ uid, ids })
    const start = () => drag.rearrange(() => select(new Set()))
    const stop = async () => {
      if (motionAllowed()) {
        const fade = bar.current?.animate(
          { opacity: 0 },
          { duration: BAR_OUT_MS, fill: "forwards" },
        )
        // Cancelled when the bar went away by itself.
        await fade?.finished.catch(() => undefined)
      }
      drag.rearrange(() => setState(null))
    }
    return { drag, bar, selected, select, start, stop }
  }, [drag, selected, uid])
}

export type Selecting = ReturnType<typeof useSelecting>
