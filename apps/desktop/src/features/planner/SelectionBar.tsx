// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ArrowDownToLine, ArrowUpToLine, type LucideIcon, Trash2 } from "lucide-react"
import { useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import type { Plan } from "@/domain/plan"
import { moveGoals, removeGoals, setGoalsOff } from "@/domain/planEdits"
import { text } from "@/i18n"
import { usePlannerStore } from "@/stores/plannerStore"
import type { Selecting } from "./useSelecting"

const t = text.planner.select

type Action = "first" | "last" | "off" | "on" | "remove"
const ACTIONS: readonly { id: Action; icon?: LucideIcon }[] = [
  { id: "first", icon: ArrowUpToLine },
  { id: "last", icon: ArrowDownToLine },
  { id: "off" },
  { id: "on" },
  { id: "remove", icon: Trash2 },
]

type Props = { plan: Plan; selecting: Selecting; selected: ReadonlySet<string> }

/** How many goals are selected and what to do to them; stays in view as the cards scroll. */
export function SelectionBar({ plan, selecting, selected }: Props) {
  // The count stays in the title while the dialog fades out, when none are selected any more.
  const [asking, setAsking] = useState({ open: false, count: 0 })
  const { drag, bar, select, stop } = selecting
  const { goals } = plan
  const all = selected.size === goals.length
  const picked = goals.filter(goal => selected.has(goal.id))
  const change = (edit: (plan: Plan) => Plan) =>
    drag.rearrange(() => usePlannerStore.getState().change(edit))
  const run = (action: Action) => {
    if (action === "remove") setAsking({ open: true, count: selected.size })
    else if (action === "first" || action === "last") change(p => moveGoals(p, selected, action))
    else change(p => setGoalsOff(p, selected, action === "off"))
  }
  const useless: Action[] = []
  if (picked.every(goal => goal.off)) useless.push("off")
  if (!picked.some(goal => goal.off)) useless.push("on")
  return (
    <section
      ref={bar}
      aria-label={t.bar}
      className="glass sticky top-3 z-10 flex flex-wrap items-center gap-2 rounded-[12px] border border-border bg-(--overlay-glass,var(--overlay)) p-2 pl-3.5 text-[13px] shadow-(--pop-shadow) [--rise-delay:0ms]"
    >
      <span role="status" className="tabular">
        {t.count(selected.size)}
      </span>
      <Button
        size="sm"
        variant="ghost"
        onPress={() => select(all ? new Set() : new Set(goals.map(goal => goal.id)))}
        className="text-(--accent-text)"
      >
        {all ? t.none : t.all}
      </Button>
      <span className="flex-1" />
      {ACTIONS.map(({ id, icon: Icon }) => (
        <Button
          key={id}
          size="sm"
          variant={id === "remove" ? "danger-soft" : "secondary"}
          isDisabled={picked.length === 0 || useless.includes(id)}
          onPress={() => run(id)}
        >
          {Icon && <Icon aria-hidden size={15} />}
          {t[id]}
        </Button>
      ))}
      <Button size="sm" variant="primary" onPress={() => void stop()}>
        {t.done}
      </Button>
      <ConfirmDelete
        open={asking.open}
        title={t.removeTitle(asking.count)}
        onAnswer={remove => {
          setAsking({ ...asking, open: false })
          if (!remove) return
          change(p => removeGoals(p, selected))
          if (all) void stop()
        }}
      >
        {t.removeBody}
      </ConfirmDelete>
    </section>
  )
}
