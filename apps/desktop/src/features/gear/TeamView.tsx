// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useState } from "react"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { LinkButton } from "@/components/LinkButton"
import { ShownCount } from "@/components/ShownCount"
import { ShowOption, ShowSettings } from "@/components/ShowSettings"
import { StatTile } from "@/components/StatTile"
import type { Account } from "@/domain/account"
import type { GearData } from "@/domain/gear"
import { gain, type MemberGear, swaps, type Team, teamGear } from "@/domain/gearTeam"
import { placeInTier, tierOf } from "@/domain/gearTiers"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { EquipAllButton } from "./EquipButton"
import { TeamRow } from "./TeamRow"

const t = text.gear.team
/** A gain smaller than a score shows is none. */
const SOME = 0.05

type Props = { account: Account; gear: GearData }

/** Whether a piece is picked for the member that it does not wear yet. */
function gains({ worn, picks }: Pick<MemberGear, "worn" | "picks">) {
  return picks?.some(pick => !worn.some(each => each.artifact === pick.artifact)) === true
}

/** Every character's best pieces, as the tab's options say to pick them. */
function useTeam({ account, gear }: Props) {
  const fromOthers = useGearViewStore(s => s.fromOthers)
  const expected = useGearViewStore(s => s.expected)
  return useMemo(
    () => teamGear(account, gear, { fromOthers, expected }),
    [account, gear, fromOthers, expected],
  )
}

/** The characters a change improves, and how many pieces change and what the scores gain. */
function summary(team: Team) {
  const changed = team.members.filter(member => !member.kept && swaps(member).length > 0)
  return {
    changed,
    up: changed.filter(member => gain(member) >= SOME),
    pieces: changed.reduce((sum, member) => sum + swaps(member).length, 0),
    gained: changed.reduce((sum, member) => sum + gain(member), 0),
  }
}

/** The tab's main numbers, at its top. */
function TeamStats({ team }: { team: Team }) {
  const { up, pieces, gained } = summary(team)
  // As ScoreChange writes it: a gain that rounds to nothing has no sign.
  const sum = Math.abs(gained) < SOME ? "0.0" : gained.toFixed(1)
  return (
    <div className="flex flex-wrap gap-2">
      <StatTile label={t.up} value={up.length} unit={t.characterUnit} />
      <StatTile label={t.swaps} value={pieces} unit={t.pieceUnit} />
      <StatTile label={t.gain} value={gained >= SOME ? `+${sum}` : sum.replace("-", "\u2212")} />
    </div>
  )
}

/**
 * Every character that wears artifacts with the five that score the highest for it, in the
 * order they pick: what would change, and how many characters with none are left out.
 */
export function TeamView(props: Props) {
  const { gear } = props
  const expected = useGearViewStore(s => s.expected)
  const [onlyUp, setOnlyUp] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const team = useTeam(props)
  const { changed, up } = summary(team)
  const shown = onlyUp ? up : team.members
  if (team.members.length === 0 && team.bench.length === 0) {
    return <EmptyState>{text.gear.noWearers}</EmptyState>
  }
  return (
    <>
      {team.members.length > 0 && <TeamStats team={team} />}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-[12px] text-muted">{t.line}</p>
        <ToPriority />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.show} className="flex flex-wrap gap-1.5">
          <FilterChip pressed={!onlyUp} onPress={() => setOnlyUp(false)}>
            {t.showAll(formatNumber(team.members.length))}
          </FilterChip>
          <FilterChip pressed={onlyUp} onPress={() => setOnlyUp(true)}>
            {t.showUp(formatNumber(up.length))}
          </FilterChip>
        </fieldset>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Options />
          <EquipAllButton
            wanted={(onlyUp ? up : changed).filter(gains).map(member => ({
              characterKey: member.character.key,
              picks: (member.picks ?? []).map(pick => pick.artifact),
            }))}
          />
          <ShownCount shown={shown.length} total={team.members.length} format={t.shown} />
        </div>
      </div>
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
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[12px] text-muted">{t.bench(team.bench.length)}</p>
          <ToPriority />
        </div>
      )}
    </>
  )
}

/** Opens the tab the order characters pick in is set on. */
function ToPriority() {
  return (
    <LinkButton
      label={t.toPriority}
      onPress={() => useGearViewStore.getState().setView("priority")}
    />
  )
}

/** "Options": the choices few players change, out of the way. */
function Options() {
  const fromOthers = useGearViewStore(s => s.fromOthers)
  const expected = useGearViewStore(s => s.expected)
  const { setFromOthers, setExpected } = useGearViewStore.getState()
  return (
    <ShowSettings label={t.options} title={t.optionsLabel}>
      <ShowOption
        name={t.fromOthers}
        hint={t.fromOthersHint}
        on={fromOthers}
        onChange={setFromOthers}
      />
      <ShowOption name={t.expected} hint={t.expectedHint} on={expected} onChange={setExpected} />
    </ShowSettings>
  )
}
