// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Card, MaterialTotal, Plan } from "@/domain/plan"
import type { DomainDay } from "@/domain/planner"
import type { ResinEstimate } from "@/domain/resinEstimate"
import { cn } from "@/lib/cn"
import { usePlannerViewStore } from "@/stores/plannerViewStore"
import { CompactCard } from "./CompactCard"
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

/** The goals' cards, large or compact, in the plan's order. */
export function GoalBoard(props: Props) {
  const { plan, cards, totals, day, resin, flash, selecting, onEdit, onReplace } = props
  const { drag, selected, select } = selecting
  const compact = usePlannerViewStore(s => s.view) === "compact"
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {selected && <SelectionBar plan={plan} selecting={selecting} selected={selected} />}
      <div
        className={cn(
          "grid",
          compact
            ? "grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2"
            : "grid-cols-[repeat(auto-fill,minmax(360px,1fr))] gap-4",
        )}
      >
        {cards.map((card, index) => {
          const { id } = card.goal
          const common = {
            card,
            resin: resin?.get(id),
            flash: id === flash,
            // A press picks the card while goals are being selected.
            drag:
              cards.length > 1 && !selected
                ? {
                    item: drag.item(index),
                    handle: drag.handle(index),
                    rearrange: drag.rearrange,
                  }
                : undefined,
            selection: selected && {
              selected: selected.has(id),
              toggle: () => {
                const next = new Set(selected)
                if (!next.delete(id)) next.add(id)
                select(next)
              },
            },
            slideRef: drag.item(index).ref,
            onEdit: () => onEdit(id),
          }
          return compact ? (
            <CompactCard key={id} {...common} />
          ) : (
            <GoalCard
              key={id}
              {...common}
              totals={totals}
              day={day}
              onReplace={() => onReplace(card)}
            />
          )
        })}
      </div>
    </div>
  )
}
