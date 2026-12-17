// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useState } from "react"
import { Notice } from "@/components/Notice"
import { useSnapshotTime } from "@/components/SnapshotLine"
import { type Goal, planCards } from "@/domain/plan"
import { replaceCustom, replaceCustomWeapon } from "@/domain/planEdits"
import { domainDay } from "@/domain/planner"
import { estimateResin, resinTerms } from "@/domain/resinEstimate"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { motionAllowed } from "@/lib/motion"
import { useRoute } from "@/lib/route"
import { useNow } from "@/lib/useNow"
import { usePlannerStore } from "@/stores/plannerStore"
import { AddGoal, type Adding } from "./AddGoal"
import { GoalBoard } from "./GoalBoard"
import { GoalEditor, type Update } from "./GoalEditor"
import { PlannerToolbar } from "./PlannerToolbar"
import { SummaryPanel, TodayPanel } from "./SidePanels"
import { UpgradePanel } from "./UpgradePanel"
import { usePlannerCards } from "./usePlannerCards"
import { useSelecting } from "./useSelecting"

const t = text.planner
/** How long a card jumped to keeps its outline; the fade is in index.css. */
const FLASH_MS = 1600

/**
 * #/planner/<goal id>, from the upgrade panel: once the cards are there, scrolls
 * that goal's card into view, focuses it and outlines it a moment, then drops the id from
 * the address so the same jump works again. Returns the goal outlined.
 */
function useJump(ready: boolean) {
  const route = useRoute()
  const target = route.page === "planner" ? route.param : undefined
  const [flash, setFlash] = useState<string>()
  useEffect(() => {
    if (!ready || target === undefined) return
    // Replaced, not pushed, so going back skips the jump.
    location.replace("#/planner")
    const card = [...document.querySelectorAll<HTMLElement>("[data-goal]")].find(
      el => el.dataset.goal === target,
    )
    if (!card) return
    card.scrollIntoView({ block: "center", behavior: motionAllowed() ? "smooth" : "auto" })
    card.focus({ preventScroll: true })
    setFlash(target)
  }, [ready, target])
  useEffect(() => {
    if (flash === undefined) return
    const timer = setTimeout(() => setFlash(undefined), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])
  return flash
}

/** A goal picked to add to an account's plan, with the weapon the character wields. */
type Draft = { uid: number | null; goal: Goal; weapon?: Goal }

/** Goals for raising characters and weapons, against the current account's bag. */
export function PlannerPage() {
  const { snapshot, account, uid, plan, ready, failed, cards, totals } = usePlannerCards()
  const now = useNow()
  const day = useMemo(() => domainDay(now), [now])
  const takenAt = snapshot?.takenAt
  const resin = useMemo(() => {
    if (!account || takenAt === undefined) return undefined
    const terms = resinTerms(account, plan, takenAt, now)
    return {
      total: estimateResin(totals.values(), terms),
      cards: new Map(cards.map(card => [card.goal.id, estimateResin(card.lines, terms)])),
    }
  }, [account, plan, takenAt, now, totals, cards])
  const error = usePlannerStore(s => s.error)
  const saveError = usePlannerStore(s => s.saveError)
  const flash = useJump(ready)
  const selecting = useSelecting(uid, plan)
  const [adding, setAdding] = useState<Adding | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  /** Kept out of the plan till the editor's Add. */
  const [drafted, setDraft] = useState<Draft | null>(null)
  const draft = drafted?.uid === uid ? drafted : null
  const draftGoal = draft?.goal
  const draftCard = useMemo(
    () =>
      account && draftGoal
        ? planCards({ goals: [draftGoal], focus: plan.focus }, account, new Map())[0]
        : undefined,
    [account, draftGoal, plan.focus],
  )
  const update: Update = edit => {
    if (draft) return setDraft(d => d && { ...d, goal: edit(d.goal) })
    usePlannerStore.getState().change(p => ({
      ...p,
      goals: p.goals.map(goal => (goal.id === editing ? edit(goal) : goal)),
    }))
  }
  const time = useSnapshotTime(snapshot)
  // Most of the page, left as it is while a dialog opens, closes or edits a draft.
  const board = useMemo(
    () => (
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[304px_1fr]">
        {/* Under the cards in a narrow window, where they would push the cards out of view. */}
        <div className="order-last flex flex-col gap-4 lg:order-first">
          {cards.length > 0 && <UpgradePanel cards={cards} />}
          <TodayPanel totals={totals} day={day} />
          <SummaryPanel
            totals={totals}
            order={plan.summaryOrder}
            resin={account && resin && { account, plan, estimate: resin.total, now }}
          />
        </div>
        {cards.length === 0 ? (
          <Notice title={t.empty} detail={t.emptyDetail} />
        ) : (
          <GoalBoard
            plan={plan}
            cards={cards}
            totals={totals}
            day={day}
            resin={resin?.cards}
            flash={flash}
            selecting={selecting}
            onEdit={setEditing}
            onReplace={({ goal }) =>
              setAdding({
                kind: goal.kind === "customWeapon" ? "weapon" : "character",
                replacing: goal.id,
              })
            }
          />
        )}
      </div>
    ),
    [account, cards, totals, plan, day, now, resin, flash, selecting],
  )
  return (
    <div className="flex flex-col gap-4 p-6">
      <header className="flex flex-wrap items-end gap-3">
        <div className="flex flex-[1_1_320px] flex-col">
          <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
          {account && ready && (
            <span className="text-[12px] text-muted tabular">
              {time && (
                <>
                  <span className={cn(time.old && "text-(--warn)")}>
                    {time.old ? text.snapshot.older(time.at) : t.bagAt(time.at)}
                  </span>
                  {" · "}
                </>
              )}
              {t.goals(plan.goals.length, plan.goals.filter(goal => goal.off).length)}
            </span>
          )}
        </div>
        {account && ready && uid !== null && (
          <PlannerToolbar
            uid={uid}
            plan={plan}
            account={account}
            selecting={selecting}
            onAdd={kind => setAdding({ kind })}
          />
        )}
      </header>
      {!snapshot && <Notice title={t.noAccount} detail={t.noAccountDetail} />}
      {snapshot && uid === null && <Notice title={t.noUid} detail={t.noUidDetail} />}
      {failed && <Notice tone="err" title={t.loadFailed} detail={error ?? ""} />}
      {saveError && <Notice tone="err" title={t.saveFailed} detail={saveError} />}
      {account && ready && board}
      {account && ready && (
        <AddGoal
          adding={adding}
          account={account}
          plan={plan}
          onClose={() => setAdding(null)}
          onPickMany={added => {
            setAdding(null)
            usePlannerStore.getState().change(p => ({ ...p, goals: [...p.goals, ...added] }))
          }}
          onPick={(goal, weapon) => {
            setAdding(null)
            const { change } = usePlannerStore.getState()
            const replacing = adding?.replacing
            if (replacing !== undefined) {
              if (goal.kind === "character") change(p => replaceCustom(p, replacing, goal.key))
              if (goal.kind === "weapon") {
                change(p => replaceCustomWeapon(p, replacing, goal, account))
              }
              return
            }
            setDraft({
              uid,
              goal: { ...goal, id: crypto.randomUUID() },
              weapon: weapon && { ...weapon, id: crypto.randomUUID() },
            })
          }}
        />
      )}
      <GoalEditor
        card={draftCard ?? cards.find(card => card.goal.id === editing)}
        update={update}
        onClose={() => {
          setDraft(null)
          setEditing(null)
        }}
        onAdd={
          draft
            ? () => {
                const { goal, weapon } = draft
                const added = weapon ? [goal, weapon] : [goal]
                usePlannerStore.getState().change(p => ({ ...p, goals: [...p.goals, ...added] }))
                setDraft(null)
              }
            : undefined
        }
      />
    </div>
  )
}
