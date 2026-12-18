// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { SlidersHorizontal } from "lucide-react"
import { useMemo, useState } from "react"
import { TickBox } from "@/components/CheckboxField"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Panel } from "@/components/Panel"
import { ScoreChange } from "@/components/ScoreChange"
import type { Account } from "@/domain/account"
import type { GearData } from "@/domain/gear"
import { gain, swaps, teamGear } from "@/domain/gearTeam"
import { placeInTier, tierOf } from "@/domain/gearTiers"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { TeamRow } from "./TeamRow"

const t = text.gear.team
/** A gain smaller than a score shows is none. */
const SOME = 0.05

type Props = { account: Account; gear: GearData }

/**
 * Every character that wears artifacts with the five that score the highest for it, in the
 * order they pick: what would change, how much the scores gain, and how many characters with
 * none are left out.
 */
export function TeamView({ account, gear }: Props) {
  const fromOthers = useGearViewStore(s => s.fromOthers)
  const expected = useGearViewStore(s => s.expected)
  const [onlyUp, setOnlyUp] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const team = useMemo(
    () => teamGear(account, gear, { fromOthers, expected }),
    [account, gear, fromOthers, expected],
  )
  const changed = team.members.filter(member => !member.kept && swaps(member).length > 0)
  const up = changed.filter(member => gain(member) >= SOME)
  const pieces = changed.reduce((sum, member) => sum + swaps(member).length, 0)
  const gained = changed.reduce((sum, member) => sum + gain(member), 0)
  const shown = onlyUp ? up : team.members
  if (team.members.length === 0 && team.bench.length === 0) {
    return <EmptyState>{text.gear.noWearers}</EmptyState>
  }
  return (
    <>
      <Panel className="flex-row flex-wrap items-center gap-x-8 gap-y-3">
        <Figure label={t.up} value={t.characters(formatNumber(up.length))} />
        <Figure label={t.swaps} value={t.pieces(formatNumber(pieces))} />
        <Figure label={t.gain} value={<ScoreChange by={gained} />} />
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <fieldset aria-label={t.show} className="flex flex-wrap gap-1.5">
            <FilterChip pressed={!onlyUp} onPress={() => setOnlyUp(false)}>
              {t.showAll(formatNumber(team.members.length))}
            </FilterChip>
            <FilterChip pressed={onlyUp} onPress={() => setOnlyUp(true)}>
              {t.showUp(formatNumber(up.length))}
            </FilterChip>
          </fieldset>
          <Options />
        </div>
      </Panel>
      <p className="text-[12px] text-muted">
        {t.line} <ToPriority />
      </p>
      {shown.length === 0 ? (
        <EmptyState>{team.members.length === 0 ? t.none : t.noneUp}</EmptyState>
      ) : (
        <ul aria-label={t.list} className="flex flex-col gap-2">
          {shown.map(member => {
            const { key } = member.character
            return (
              <TeamRow
                key={key}
                member={member}
                gear={gear}
                givenTo={team.givenTo}
                expected={expected}
                open={opened === key}
                onToggle={() => setOpened(opened === key ? null : key)}
                tier={tierOf(gear.tiers, key)}
                onRemove={() =>
                  useGearStore
                    .getState()
                    .change(data => ({ ...data, tiers: placeInTier(data.tiers, key, null) }))
                }
              />
            )
          })}
        </ul>
      )}
      {team.bench.length > 0 && (
        <p className="text-[12px] text-muted">
          {t.bench(team.bench.length)} <ToPriority />
        </p>
      )}
    </>
  )
}

/** Opens the tab the order characters pick in is set on. */
function ToPriority() {
  return (
    <button
      type="button"
      onClick={() => useGearViewStore.getState().setView("priority")}
      className="cursor-pointer rounded-[4px] text-(--accent-text) hover:underline focus-visible:outline-2 focus-visible:outline-(--focus)"
    >
      {t.toPriority}
    </button>
  )
}

function Figure({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="tabular font-semibold text-[20px] leading-[1.4]">{value}</span>
    </div>
  )
}

/** "Options": the choices few players change, out of the way. */
function Options() {
  const fromOthers = useGearViewStore(s => s.fromOthers)
  const expected = useGearViewStore(s => s.expected)
  const { setFromOthers, setExpected } = useGearViewStore.getState()
  return (
    <Popover>
      <Button
        variant="ghost"
        className="btn-own-bg h-9 min-w-0 gap-1.5 rounded-[9px] border border-(--field-border) bg-(--field-background) px-2.5 font-normal text-[13px] text-foreground"
      >
        <SlidersHorizontal aria-hidden className="size-3.5 flex-none text-muted" />
        {t.options}
      </Button>
      <Popover.Content placement="bottom end" offset={6} className="pop w-[340px]">
        <Popover.Dialog
          aria-label={t.optionsLabel}
          className="pop-pad flex flex-col gap-1 p-2 text-[13px] outline-none"
        >
          <Option
            checked={fromOthers}
            label={t.fromOthers}
            hint={t.fromOthersHint}
            onChange={setFromOthers}
          />
          <Option
            checked={expected}
            label={t.expected}
            hint={t.expectedHint}
            onChange={setExpected}
          />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

type OptionProps = {
  checked: boolean
  label: string
  hint: string
  onChange: (checked: boolean) => void
}

function Option({ checked, label, hint, onChange }: OptionProps) {
  return (
    <label className="flex cursor-pointer select-none items-start gap-2.5 rounded-[8px] px-2 py-2 hover:bg-default has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-(--focus)">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.currentTarget.checked)}
        className="sr-only"
      />
      <TickBox checked={checked} className="mt-0.5" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span>{label}</span>
        <span className="text-[12px] text-muted">{hint}</span>
      </span>
    </label>
  )
}
