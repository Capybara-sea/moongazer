// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useLayoutEffect, useState } from "react"
import { EmptyState } from "@/components/EmptyState"
import type { Card, MaterialTotal, Plan } from "@/domain/plan"
import type { DomainDay } from "@/domain/planner"
import type { ResinEstimate } from "@/domain/resinEstimate"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { usePlannerViewStore } from "@/stores/plannerViewStore"
import { CompactCard } from "./CompactCard"
import { DoneGoals } from "./DoneGoals"
import { GoalCard } from "./GoalCard"
import { SelectionBar } from "./SelectionBar"
import type { Selecting } from "./useSelecting"

type Props = {
  plan: Plan
  cards: readonly Card[]
  totals: ReadonlyMap<string, MaterialTotal>
  day: DomainDay
  /** Each card's estimate, by its goal's id. */
  resin?: ReadonlyMap<string, ResinEstimate>
  /** The goal outlined a moment. */
  flash: string | undefined
  selecting: Selecting
  onEdit: (goal: string) => void
  onReplace: (card: Card) => void
}

/**
 * The completed goals' ids, which follow `cards` before the next paint but as a change of their
 * own, so that the cards slide whatever completed a goal: an edit, or a sync.
 */
function useDone(cards: readonly Card[], rearrange: Selecting["drag"]["rearrange"]) {
  const now = cards.flatMap(card => (card.done ? [card.goal.id] : []))
  const [shown, setShown] = useState(now)
  const key = JSON.stringify(now)
  const stale = key !== JSON.stringify(shown)
  useLayoutEffect(() => {
    if (!stale) return
    let active = true
    // Out of the commit, where React cannot render at once.
    queueMicrotask(() => {
      if (active) rearrange(() => setShown(JSON.parse(key)))
    })
    return () => {
      active = false
    }
  }, [stale, key, rearrange])
  return new Set(shown)
}

/** The goals' cards, large or compact, in the plan's order; the completed ones apart, under them. */
export function GoalBoard(props: Props) {
  const { plan, cards, totals, day, resin, flash, selecting, onEdit, onReplace } = props
  const { drag, selected, select } = selecting
  const compact = usePlannerViewStore(s => s.view) === "compact"
  const doneIds = useDone(cards, drag.rearrange)
  const todo = cards.filter(card => !doneIds.has(card.goal.id))
  const done = cards.filter(card => doneIds.has(card.goal.id))
  /** What a card takes wherever it is; a press picks it while goals are being selected. */
  const common = (card: Card) => {
    const { id } = card.goal
    return {
      card,
      resin: resin?.get(id),
      flash: id === flash,
      selection: selected && {
        selected: selected.has(id),
        toggle: () => {
          const next = new Set(selected)
          if (!next.delete(id)) next.add(id)
          select(next)
        },
      },
      onEdit: () => onEdit(id),
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {selected && <SelectionBar plan={plan} selecting={selecting} selected={selected} />}
      {todo.length === 0 ? (
        <EmptyState>{text.planner.completed.all}</EmptyState>
      ) : (
        <div
          className={cn(
            "grid",
            compact
              ? "grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2"
              : "grid-cols-[repeat(auto-fill,minmax(360px,1fr))] gap-4",
          )}
        >
          {todo.map((card, index) => {
            const { id } = card.goal
            const slides = {
              drag:
                todo.length > 1 && !selected
                  ? {
                      item: drag.item(index),
                      handle: drag.handle(index),
                      rearrange: drag.rearrange,
                    }
                  : undefined,
              slideRef: drag.item(index).ref,
            }
            return compact ? (
              <CompactCard key={id} {...common(card)} {...slides} />
            ) : (
              <GoalCard
                key={id}
                {...common(card)}
                {...slides}
                totals={totals}
                day={day}
                onReplace={() => onReplace(card)}
              />
            )
          })}
        </div>
      )}
      <DoneGoals
        cards={done}
        forced={selected !== undefined || todo.length === 0}
        selecting={selecting}
        cardProps={common}
      />
    </div>
  )
}
