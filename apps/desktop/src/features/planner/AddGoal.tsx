// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { SearchBox } from "@/components/SearchBox"
import type { Account } from "@/domain/account"
import type { Goal, Plan } from "@/domain/plan"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"
import {
  batchGoals,
  characterOptions,
  customGoal,
  type Filters,
  type NewGoal,
  NO_FILTERS,
  shownOptions,
  weaponOptions,
  wieldedWeapon,
  withExpBoost,
} from "./addOptions"
import { GoalPicker } from "./GoalPicker"

const t = text.planner

/** A new goal of a kind, or, with `replacing`, the released one a custom goal turns into. */
export type Adding = { kind: "character" | "weapon"; replacing?: string }

type Props = {
  adding: Adding | null
  account: Account
  plan: Plan
  onClose: () => void
  /** `weapon`: the one the character wields, to go after it. */
  onPick: (goal: NewGoal, weapon?: NewGoal) => void
  /** Several picked together, which go in as they are. */
  onPickMany: (goals: Goal[]) => void
}

/**
 * The picker lists unplanned goals, with marked characters first. A custom goal keeps
 * its EXP boost when it turns into a real one, so the boost is offered only for a
 * new weapon.
 */
export function AddGoal({ adding, account, plan, onClose, onPick, onPickMany }: Props) {
  const [query, setQuery] = useState("")
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [boost, setBoost] = useState(false)
  const [withWeapon, setWithWeapon] = useState(true)
  /** The ids picked so far, in order; null while one is picked at a time. */
  const [many, setMany] = useState<ReadonlySet<string> | null>(null)
  // The last one stays rendered while the dialog fades out.
  const [shown, setShown] = useState(adding)
  if (adding && adding !== shown) setShown(adding)
  const kind = shown?.kind
  const replacing = shown?.replacing !== undefined
  const favorites = useLoadoutStore(s => s.settings.favorites)
  const options = useMemo(() => {
    if (kind === undefined) return []
    return kind === "weapon"
      ? weaponOptions(account, plan)
      : characterOptions(account, plan, favorites)
  }, [kind, account, plan, favorites])
  const reset = () => {
    setQuery("")
    setFilters(NO_FILTERS)
    setBoost(false)
    setWithWeapon(true)
    setMany(null)
  }
  // Auto sync may have taken some away since.
  const picked = [...(many ?? [])].flatMap(id => options.find(o => o.id === id) ?? [])
  const toggle = (id: string) => {
    const next = new Set(many)
    if (!next.delete(id)) next.add(id)
    setMany(next)
  }
  const pick = (goal: NewGoal) => {
    reset()
    const weapon =
      withWeapon && !replacing && goal.kind === "character"
        ? wieldedWeapon(account, plan, goal.key)
        : undefined
    onPick(withExpBoost(goal, boost), weapon)
  }
  return (
    <AlertDialog
      isOpen={adding !== null}
      onOpenChange={open => {
        if (open) return
        reset()
        onClose()
      }}
    >
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          {/* A fixed size, with the grid's height in GoalPicker, so searching does not move it. */}
          <AlertDialog.Dialog className="w-[720px] max-w-full">
            <AlertDialog.Header className="flex-row items-center justify-between">
              <AlertDialog.Heading>
                {kind && (replacing ? t.replace[kind] : t.addTitle[kind])}
              </AlertDialog.Heading>
              {!replacing && (
                // The body's gray, as the checkboxes there.
                <div className="text-muted">
                  <CheckboxField
                    checked={many !== null}
                    label={t.pickMany}
                    onChange={on => setMany(on ? new Set() : null)}
                  />
                </div>
              )}
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-3">
              {kind && (
                <>
                  <div className="flex items-center gap-2">
                    {/* In a dialog the box fills the row rather than keeping its 180 px. */}
                    <SearchBox
                      value={query}
                      onChange={setQuery}
                      label={t.search}
                      className="min-w-0 flex-1"
                    />
                    <CheckboxField
                      checked={filters.unmaxed}
                      label={t.onlyUnmaxed}
                      onChange={unmaxed => setFilters({ ...filters, unmaxed })}
                    />
                    {kind === "weapon" && (
                      <CheckboxField
                        checked={filters.equipped}
                        label={t.onlyEquipped}
                        onChange={equipped => setFilters({ ...filters, equipped })}
                      />
                    )}
                    {kind === "character" && !replacing && (
                      <CheckboxField
                        checked={withWeapon}
                        label={t.withWeapon}
                        onChange={setWithWeapon}
                      />
                    )}
                    {kind === "weapon" && !replacing && (
                      <CheckboxField checked={boost} label={t.expBoost} onChange={setBoost} />
                    )}
                  </div>
                  <GoalPicker
                    kind={kind}
                    options={shownOptions(options, query, filters)}
                    filters={filters}
                    onFilters={setFilters}
                    onClear={
                      query === "" &&
                      Object.values(filters).every(value => value === null || value === false)
                        ? undefined
                        : () => {
                            setQuery("")
                            setFilters(NO_FILTERS)
                          }
                    }
                    // A custom one is filled in by hand, so it is added by itself.
                    onCustom={
                      replacing || many ? undefined : () => pick(customGoal(kind, plan.defaults))
                    }
                    picked={many ?? undefined}
                    onPick={option => (many ? toggle(option.id) : pick(option.goal()))}
                  />
                </>
              )}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              {many ? (
                <>
                  <span role="status" className="flex-1 self-center text-[13px] text-muted tabular">
                    {t.select.count(picked.length)}
                  </span>
                  <Button slot="close" variant="tertiary">
                    {t.cancel}
                  </Button>
                  <Button
                    variant="primary"
                    isDisabled={picked.length === 0}
                    onPress={() => {
                      const goals = batchGoals(account, plan, picked, { withWeapon, boost })
                      reset()
                      onPickMany(goals)
                    }}
                  >
                    {t.add}
                  </Button>
                </>
              ) : (
                <Button slot="close" variant="tertiary">
                  {t.close}
                </Button>
              )}
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
