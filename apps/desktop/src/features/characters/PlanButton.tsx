// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CalendarCheck, CalendarPlus } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { type Goal, planCards } from "@/domain/plan"
import { characterOptions, type NewGoal, wieldedWeapon } from "@/features/planner/addOptions"
import { GoalEditor } from "@/features/planner/GoalEditor"
import { text } from "@/i18n"
import { navigate } from "@/lib/route"
import { usePlannerStore } from "@/stores/plannerStore"

const t = text.characterDetail

type Props = { account: Account; uid: number; characterKey: string }

/**
 * Opens the planner's goal editor on a goal for the character, which its Add puts in the plan,
 * with the weapon the character wields unless unticked; once planned, opens the goal's card.
 */
export function PlanButton({ account, uid, characterKey }: Props) {
  const storeUid = usePlannerStore(s => s.uid)
  const status = usePlannerStore(s => s.status)
  const plan = usePlannerStore(s => s.plan)
  useEffect(() => {
    void usePlannerStore.getState().load(uid)
  }, [uid])
  const [draft, setDraft] = useState<Goal | null>(null)
  // Kept after the dialog closes, so it does not change while it fades out.
  const [weapon, setWeapon] = useState<NewGoal>()
  const [withWeapon, setWithWeapon] = useState(true)
  const card = useMemo(
    () => draft && planCards({ goals: [draft], focus: plan.focus }, account, new Map())[0],
    [draft, plan.focus, account],
  )
  const ready = status === "ready" && storeUid === uid
  const failed = status === "failed" && storeUid === uid
  const planned = ready
    ? plan.goals.find(goal => goal.kind === "character" && goal.key === characterKey)
    : undefined
  const option = ready
    ? characterOptions(account, plan).find(o => o.id === characterKey)
    : undefined
  const open = () => {
    if (!option) return
    setWeapon(wieldedWeapon(account, plan, characterKey))
    setWithWeapon(true)
    setDraft({ ...option.goal(), id: crypto.randomUUID() })
  }
  const add = () => {
    if (!draft) return
    const added: Goal[] =
      weapon && withWeapon ? [draft, { ...weapon, id: crypto.randomUUID() }] : [draft]
    usePlannerStore.getState().change(p => ({ ...p, goals: [...p.goals, ...added] }))
    setDraft(null)
  }
  return (
    <>
      {planned ? (
        <Tip content={t.inPlanHint}>
          <Button variant="secondary" onPress={() => navigate("planner", planned.id)}>
            <CalendarCheck aria-hidden size={16} className="text-(--ok)" />
            {t.inPlan}
          </Button>
        </Tip>
      ) : (
        <Tip content={failed ? t.planFailed : ready ? undefined : t.planLoading}>
          <Button variant="secondary" isDisabled={!option} onPress={open}>
            <CalendarPlus aria-hidden size={16} />
            {t.addToPlan}
          </Button>
        </Tip>
      )}
      <GoalEditor
        card={card ?? undefined}
        update={edit => setDraft(goal => goal && edit(goal))}
        onClose={() => setDraft(null)}
        onAdd={draft ? add : undefined}
      >
        {weapon && (
          <div className="flex">
            <CheckboxField
              checked={withWeapon}
              label={text.planner.withWeapon}
              onChange={setWithWeapon}
            />
          </div>
        )}
      </GoalEditor>
    </>
  )
}
