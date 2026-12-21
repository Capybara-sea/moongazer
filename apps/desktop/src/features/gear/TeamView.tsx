// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { useEffect, useMemo, useState } from "react"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { LinkButton } from "@/components/LinkButton"
import { ShownCount } from "@/components/ShownCount"
import { ShowOption, ShowSettings } from "@/components/ShowSettings"
import { StatTile } from "@/components/StatTile"
import type { Account } from "@/domain/account"
import type { GearData } from "@/domain/gear"
import { improves, lineUp, type MemberGear, swaps, type Team } from "@/domain/gearTeam"
import { placeInTier, tierOf } from "@/domain/gearTiers"
import { travelerGains } from "@/domain/travelerGains"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useGearStore } from "@/stores/gearStore"
import { useGearTeamStore } from "@/stores/gearTeamStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { EquipAllButton } from "./EquipButton"
import { TeamRow } from "./TeamRow"

const t = text.gear.team
/** Work done sooner than this is not told of. */
const QUIET_MS = 300

type Props = {
  account: Account
  gear: GearData
  /** Whose the account is; a snapshot's own when it does not say. */
  owner: string
}

/** Whether a piece is picked for the member that it does not wear yet. */
function gains({ worn, picks }: Pick<MemberGear, "worn" | "picks">) {
  return picks?.some(pick => !worn.some(each => each.artifact === pick.artifact)) === true
}

/**
 * Every character's best pieces, as the tab's options say to pick them: the last ones worked out,
 * while new ones are; none before the first.
 */
function useTeam({ account, gear, owner }: Props) {
  const fromOthers = useGearViewStore(s => s.fromOthers)
  const expected = useGearViewStore(s => s.expected)
  const team = useGearTeamStore(s => s.team)
  const working = useGearTeamStore(s => s.working)
  const error = useGearTeamStore(s => s.error)
  useEffect(() => {
    const source = { ...account, travelerGains: travelerGains(account) }
    useGearTeamStore.getState().work(owner, source, gear, { fromOthers, expected })
  }, [account, gear, owner, fromOthers, expected])
  useEffect(() => () => useGearTeamStore.getState().stop(), [])
  useEffect(() => {
    if (!working) return
    let shown: string | undefined
    const timer = setTimeout(() => {
      shown = toast(t.working, { isLoading: true, timeout: 0 })
    }, QUIET_MS)
    return () => {
      clearTimeout(timer)
      if (shown !== undefined) toast.close(shown)
    }
  }, [working])
  useEffect(() => {
    if (error !== null) toast(t.failed, { description: error, variant: "danger", timeout: 0 })
  }, [error])
  const waiting = useMemo(() => {
    if (team) return undefined
    const { members, bench } = lineUp(account, gear, { expected })
    return {
      members: members.map(({ character, kept, scored }) => ({ character, kept, worn: scored })),
      bench,
    }
  }, [team, account, gear, expected])
  // After a failure the team is of what was asked before, as while the next is worked out.
  return { team, waiting, stale: working || error !== null }
}

/** The characters to change, those it improves, and how many pieces change; not those advised against. */
function summary(team: Team) {
  const changed = team.members.filter(
    member => !member.kept && !member.unadvised && swaps(member).length > 0,
  )
  return {
    changed,
    up: changed.filter(improves),
    pieces: changed.reduce((sum, member) => sum + swaps(member).length, 0),
  }
}

/** Stands for a number not worked out yet. */
const UNKNOWN = "\u2013"

/** The tab's main numbers, at its top. */
function TeamStats({ team }: { team: Team | null }) {
  const { up, pieces } = team ? summary(team) : {}
  return (
    <div className="flex flex-wrap gap-2">
      <StatTile label={t.up} value={up?.length ?? UNKNOWN} unit={t.characterUnit} />
      <StatTile label={t.swaps} value={pieces ?? UNKNOWN} unit={t.pieceUnit} />
    </div>
  )
}

/**
 * Every character that wears artifacts with the five it does best with under its build, in the
 * order they pick: what would change, and how many characters with none are left out.
 */
export function TeamView(props: Props) {
  const { gear } = props
  const expected = useGearViewStore(s => s.expected)
  const [onlyUp, setOnlyUp] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const { team, waiting, stale } = useTeam(props)
  const { changed, up } = team ? summary(team) : { changed: [], up: [] }
  const members = team?.members ?? waiting?.members ?? []
  const bench = team?.bench ?? waiting?.bench ?? []
  // Before the first result no one can be told to improve, and the list would be empty.
  const shown = onlyUp && team ? up : members
  if (members.length === 0 && bench.length === 0) {
    return <EmptyState>{text.gear.noWearers}</EmptyState>
  }
  return (
    <>
      {members.length > 0 && <TeamStats team={team} />}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-[12px] text-muted">{t.line}</p>
        <ToPriority />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.show} className="flex flex-wrap gap-1.5">
          <FilterChip pressed={!onlyUp} onPress={() => setOnlyUp(false)}>
            {t.showAll(formatNumber(members.length))}
          </FilterChip>
          <FilterChip pressed={onlyUp} onPress={() => setOnlyUp(true)}>
            {t.showUp(team ? formatNumber(up.length) : UNKNOWN)}
          </FilterChip>
        </fieldset>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Options />
          <EquipAllButton
            isDisabled={stale}
            wanted={(onlyUp ? up : changed).filter(gains).map(member => ({
              characterKey: member.character.key,
              picks: (member.picks ?? []).map(pick => pick.artifact),
            }))}
          />
          <ShownCount shown={shown.length} total={members.length} format={t.shown} />
        </div>
      </div>
      {shown.length === 0 ? (
        <EmptyState>{members.length === 0 ? t.none : t.noneUp}</EmptyState>
      ) : (
        <ul aria-label={t.list} className="flex flex-col gap-2">
          {shown.map(member => {
            const { key } = member.character
            return (
              <TeamRow
                key={key}
                member={member}
                gear={gear}
                givenTo={team?.givenTo}
                stale={stale}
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
      {bench.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[12px] text-muted">{t.bench(bench.length)}</p>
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
