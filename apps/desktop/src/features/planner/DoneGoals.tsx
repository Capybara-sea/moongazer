// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronRight } from "lucide-react"
import { type ComponentProps, useId, useRef, useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import { Fold } from "@/components/Fold"
import { Panel } from "@/components/Panel"
import type { Card } from "@/domain/plan"
import { removeDone } from "@/domain/planEdits"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { motionAllowed } from "@/lib/motion"
import { usePlannerStore } from "@/stores/plannerStore"
import { usePlannerViewStore } from "@/stores/plannerViewStore"
import { CompactCard } from "./CompactCard"
import type { Selecting } from "./useSelecting"

const t = text.planner.completed
const NONE: ReadonlySet<string> = new Set()
const OUT_MS = 150

type Props = {
  /** The completed goals' cards. */
  cards: readonly Card[]
  /** Open whatever was last chosen: while goals are being selected, or with no others to show. */
  forced: boolean
  selecting: Selecting
  cardProps: (card: Card) => ComponentProps<typeof CompactCard>
}

/** The completed goals under the others, folded away at first; nothing while there are none. */
export function DoneGoals({ cards, forced, selecting, cardProps }: Props) {
  const doneOpen = usePlannerViewStore(s => s.doneOpen)
  // The goals asked about stay in the title while the dialog fades out.
  const [asking, setAsking] = useState({ open: false, ids: NONE })
  const panel = useRef<HTMLElement>(null)
  const id = useId()
  const open = forced || doneOpen
  const title = t.title(cards.length)
  const remove = async () => {
    if (motionAllowed()) {
      const fade = panel.current?.animate({ opacity: 0 }, { duration: OUT_MS, fill: "forwards" })
      // Cancelled when the panel went away by itself.
      await fade?.finished.catch(() => undefined)
      // Shown again if any of them is no longer completed and the rest stay.
      requestAnimationFrame(() => fade?.cancel())
    }
    selecting.drag.rearrange(() =>
      usePlannerStore.getState().change(p => removeDone(p, cards, asking.ids)),
    )
  }
  return (
    <>
      {cards.length > 0 && (
        // The cards are in by as much as their outlines need, which the fold would cut off.
        <Panel
          ref={el => {
            panel.current = el
            return selecting.drag.below(el)
          }}
          aria-label={title}
          className="gap-0 px-3.5 py-2.5"
        >
          <div className="flex min-h-9 items-center justify-between gap-3 px-1.5">
            <h2 className="font-semibold text-[15px]">
              {/* Forced open, its arrow goes and the title takes the arrow's place. */}
              <button
                type="button"
                disabled={forced}
                aria-expanded={open}
                aria-controls={id}
                onClick={() => usePlannerViewStore.getState().setDoneOpen(!open)}
                className={cn(
                  "-ml-1.5 flex h-8 items-center gap-1.5 rounded-[8px] pr-2.5 pl-1.5 transition-[translate,background-color] duration-200 ease-(--ease-out-soft) focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none",
                  forced ? "-translate-x-5.5" : "cursor-pointer hover:bg-default/60",
                )}
              >
                <span
                  className={cn(
                    "transition-opacity duration-200 motion-reduce:transition-none",
                    forced && "opacity-0",
                  )}
                >
                  <ChevronRight
                    aria-hidden
                    className={cn("mg-fold-arrow size-4 text-muted", open && "rotate-90")}
                  />
                </span>
                {title}
              </button>
            </h2>
            <Button
              variant="danger-soft"
              onPress={() =>
                setAsking({ open: true, ids: new Set(cards.map(card => card.goal.id)) })
              }
              className={cn("btn-s", selecting.selected && "invisible")}
            >
              {t.remove}
            </Button>
          </div>
          <Fold
            open={open}
            id={id}
            className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2 p-1.5"
          >
            {cards.map(card => (
              <CompactCard key={card.goal.id} {...cardProps(card)} inset />
            ))}
          </Fold>
        </Panel>
      )}
      <ConfirmDelete
        open={asking.open}
        title={t.removeTitle(asking.ids.size)}
        onAnswer={yes => {
          setAsking({ ...asking, open: false })
          if (yes) void remove()
        }}
      >
        {text.planner.select.removeBody}
      </ConfirmDelete>
    </>
  )
}
