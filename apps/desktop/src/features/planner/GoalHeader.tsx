// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { GripVertical, Pencil, Trash2 } from "lucide-react"
import { TickBox } from "@/components/CheckboxField"
import { GameIcon } from "@/components/GameIcon"
import { Switch } from "@/components/Switch"
import { tagClass } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { characterData, lookup } from "@/domain/names"
import { type Card, type Goal, goalName, type Plan } from "@/domain/plan"
import { removeGoals, setGoalsOff } from "@/domain/planEdits"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import type { DragHandleProps, DragItemProps } from "@/lib/useDragOrder"
import { usePlannerStore } from "@/stores/plannerStore"
import type { Selection } from "./Selecting"

const t = text.planner

/** What a card switched off fades; its controls stay as they are, to switch it back on. */
export function dimmed(off: boolean) {
  return cn(
    "transition-opacity duration-200 ease-(--ease-out-soft) motion-reduce:transition-none",
    off && "opacity-45",
  )
}

/** A card's part in reordering the list (useDragOrder); none while it is the only one. */
export type CardDrag = {
  item: DragItemProps
  handle: DragHandleProps
  rearrange: (change: () => void) => void
}

/** The id of a card's title, which names the card. */
export const goalTitleId = (goal: string) => `goal-title-${goal}`

type Props = {
  card: Card
  drag: CardDrag | undefined
  selection: Selection | undefined
  onEdit: () => void
  onReplace: () => void
}

/**
 * A card's first row: a grip to move it by, name, tag and wielder, then
 * switching the goal off, editing and deleting it. What does not fit between
 * the name and the controls goes under the name, which is cut short last.
 */
export function GoalHeader({ card, drag, selection, onEdit, onReplace }: Props) {
  const { goal, standing, wielder, off } = card
  const tag = standing === "owned" ? undefined : t.tags[standing]
  const holder = wielder ? characterData(wielder) : undefined
  const name = goalName(goal)
  const custom = goal.kind === "custom" || goal.kind === "customWeapon"
  // Switching off or deleting changes the card's size or takes it out, so the others slide.
  const edit = (change: (plan: Plan) => Plan) => {
    const save = () => usePlannerStore.getState().change(change)
    if (drag) drag.rearrange(save)
    else save()
  }
  return (
    <div className="flex items-center gap-2">
      <CardGrip name={name} drag={drag} selection={selection} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <h3
          id={goalTitleId(goal.id)}
          className={cn("max-w-full truncate font-semibold text-[15px]", dimmed(off))}
        >
          {name}
        </h3>
        <div className={cn("flex flex-auto items-center gap-2", dimmed(off))}>
          {tag && (
            <Tip
              content={standing === "otherElement" ? t.otherElementTip : undefined}
              className={tagClass()}
            >
              {tag}
            </Tip>
          )}
          {holder && (
            <GameIcon
              icon={holder.icon}
              label={t.wielder(
                wielder === "Traveler" ? lookup("characters", "Traveler").name : holder.name,
              )}
              placeholder={Array.from(holder.name)[0]}
              className="size-6 flex-none rounded-full bg-surface-secondary text-[11px]"
            />
          )}
        </div>
        {custom && (
          <button
            type="button"
            onClick={onReplace}
            className="min-w-0 cursor-pointer text-left text-(--accent-text) text-[12px] hover:underline"
          >
            {t.replace[goal.kind === "custom" ? "character" : "weapon"]}
          </button>
        )}
      </div>
      {/* Out of reach while goals are being selected, their room kept so that nothing moves. */}
      <div className={cn("flex flex-none items-center gap-2", selection && "invisible")}>
        <span aria-hidden className="text-[12px] text-muted">
          {t.off}
        </span>
        <Switch
          checked={off}
          label={t.offLabel(name)}
          onChange={on => edit(plan => setGoalsOff(plan, new Set([goal.id]), on))}
        />
        <div className="flex flex-none">
          <EditGoal goal={goal} onEdit={onEdit} className="btn-s" />
          <RemoveGoal
            name={name}
            onRemove={() => edit(plan => removeGoals(plan, new Set([goal.id])))}
          />
        </div>
      </div>
    </div>
  )
}

type GripProps = { name: string } & Pick<Props, "drag" | "selection">

/** What a card is moved by, or while goals are being selected, whether this one is. */
export function CardGrip({ name, drag, selection }: GripProps) {
  if (selection) {
    // As wide as the grip, so that the name stays where it was.
    return (
      <span className="-ml-1.5 flex w-5 flex-none justify-center">
        <TickBox checked={selection.selected} />
      </span>
    )
  }
  if (!drag) return null
  return (
    <Tip content={t.priorityHint} className="contents">
      <button
        type="button"
        {...drag.handle}
        aria-label={t.dragLabel(name)}
        aria-description={t.priorityHint}
        className="-ml-1.5 flex h-7 w-5 flex-none cursor-grab items-center justify-center rounded-[6px] text-muted transition-colors duration-150 hover:bg-default/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"
      >
        <GripVertical aria-hidden size={15} />
      </button>
    </Tip>
  )
}

type EditProps = { goal: Goal; onEdit: () => void; className: string }

/** The pencil that opens a goal's editor; `className` sets its size. */
export function EditGoal({ goal, onEdit, className }: EditProps) {
  const custom = goal.kind === "custom" || goal.kind === "customWeapon"
  const name = goalName(goal)
  return (
    <Tip content={custom ? t.editCustom : t.edit} className="flex flex-none">
      <Button
        variant="ghost"
        isIconOnly
        aria-label={custom ? t.editCustomLabel(name) : t.editLabel(name)}
        onPress={onEdit}
        className={cn("min-w-0 flex-none text-muted hover:text-foreground", className)}
      >
        <Pencil aria-hidden size={15} />
      </Button>
    </Tip>
  )
}

/** Deleting a goal cannot be undone, so it asks once more beside the button. */
function RemoveGoal({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <Popover>
      <Button
        variant="ghost"
        isIconOnly
        aria-label={t.removeLabel(name)}
        className="btn-s min-w-0 flex-none text-muted hover:text-(--err)"
      >
        <Trash2 aria-hidden size={15} />
      </Button>
      <Popover.Content placement="bottom end" offset={6} className="pop w-[236px]">
        <Popover.Dialog
          aria-label={t.remove}
          className="pop-pad gap-3 p-3.5 text-[13px] outline-none"
        >
          <p>{t.removeAsk}</p>
          <div className="flex justify-end gap-2">
            <Button slot="close" variant="tertiary" size="sm">
              {t.cancel}
            </Button>
            <Button variant="danger" size="sm" onPress={onRemove}>
              {t.removeYes}
            </Button>
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
