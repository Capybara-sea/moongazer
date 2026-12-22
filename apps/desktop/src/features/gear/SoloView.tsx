// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { TrendingUp, TriangleAlert } from "lucide-react"
import { useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { EmptyState } from "@/components/EmptyState"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import { Tip } from "@/components/Tip"
import { wielderKey } from "@/domain/builds"
import { buildsOf, CURRENT, type GearData } from "@/domain/gear"
import type { SoloMark } from "@/domain/gearSolo"
import { gearable, suggestedFive, withPiece } from "@/domain/gearTeam"
import { type Artifact, type Character, SLOTS } from "@/domain/good"
import { text } from "@/i18n"
import { useGearViewStore } from "@/stores/gearViewStore"
import { CharacterHead } from "./CharacterHead"
import { ChoiceBox } from "./ChoiceBox"
import { changeText } from "./changes"
import { EquipButton } from "./EquipButton"
import { buildOptions, pickBuild, pickedBy } from "./picking"
import { Rail, type RailMark } from "./Rail"
import { NoMatchLine } from "./Readings"
import { SoloSlots } from "./SoloSlots"
import { SoloVerdict } from "./SoloVerdict"
import { StatsCompare } from "./StatsCompare"
import { type GearProps, NO_TRIES, useMarks, useSolo } from "./useSolo"
import { tableOf } from "./values"

const t = text.gear.solo
const STATUSES = [
  { id: "change", label: text.gear.rail.statuses.change, icon: <TrendingUp size={14} /> },
  { id: "choose", label: text.gear.rail.statuses.choose, icon: <TriangleAlert size={14} /> },
]

/** The character shown beside a list: the one picked, any Traveler for another, else the first. */
export const shownOf = (keys: readonly string[], picked: string | null) =>
  keys.find(key => key === picked) ??
  keys.find(key => picked !== null && wielderKey(key) === wielderKey(picked)) ??
  keys[0]

/**
 * One character with its best pieces, whatever the others need: what they come to, each slot's
 * pieces with what else could go there, and the stats before and after.
 */
export function SoloView(props: GearProps) {
  const { account, gear } = props
  const picked = useGearViewStore(s => s.character)
  const keys = useMemo(() => {
    const able = new Set(gearable(account, gear).map(({ character }) => character.key))
    return tableOf(account, gear)
      .wearers.map(({ character }) => character.key)
      .filter(key => able.has(key))
  }, [account, gear])
  const lend = useGearViewStore(s => s.lend)
  const found = useMarks(props, keys, lend)
  const marks = useMemo(() => (found ? marksOf(found, gear) : undefined), [found, gear])
  const shown = shownOf(keys, picked)
  const character = account.characters.find(({ key }) => key === shown)
  if (!character) return <EmptyState>{text.gear.noWearers}</EmptyState>
  return (
    <>
      <p className="text-[12px] text-muted">{t.line}</p>
      <div className="grid items-start gap-4 min-[900px]:grid-cols-[180px_minmax(0,1fr)] min-[1180px]:grid-cols-[200px_minmax(0,1fr)]">
        <Rail
          tab="solo"
          characterKeys={keys}
          shownKey={character.key}
          statuses={STATUSES}
          marks={marks}
        />
        <Panel className="min-w-0">
          <CharacterHead account={account} character={character} />
          <Solo key={character.key} {...props} character={character} />
        </Panel>
      </div>
    </>
  )
}

/** What the list says of each character; nothing of one that keeps its pieces. */
function marksOf(found: Readonly<Record<string, SoloMark>>, { kept }: GearData) {
  return new Map(
    Object.entries(found).flatMap(([key, each]): [string, RailMark][] => {
      const { group, by = 0 } = each
      // One geared by a build of the player's choice for less is left as chosen.
      const lost = group === "change" && each.by !== undefined && by <= 0
      if (kept.includes(key) || group === "stay" || lost) return []
      return [[key, { status: group, by: group === "change" ? by : 0, mark: markIcon(each) }]]
    }),
  )
}

/** The mark at the end of a row: how much more, or that there is a choice to make. */
function markIcon({ group, by, next }: SoloMark) {
  if (group === "choose") {
    return <TriangleAlert aria-hidden size={14} className="flex-none text-(--warn)" />
  }
  return (
    <span className="tabular flex-none font-semibold text-(--ok) text-[12px]">
      {by === undefined ? <TrendingUp aria-hidden size={14} /> : changeText(next.kind, by)}
    </span>
  )
}

/** Pieces tried, and what they were tried on: anything else drops them. */
type Tries = { pieces: readonly Artifact[]; for: readonly unknown[] }

function Solo(props: GearProps & { character: Character }) {
  const { account, gear, character } = props
  const { key } = character
  const lend = useGearViewStore(s => s.lend)
  const expected = useGearViewStore(s => s.expected)
  const [tried, setTried] = useState<Tries | null>(null)
  const basis = [account, gear, lend, expected]
  const tries =
    tried && basis.every((each, index) => each === tried.for[index]) ? tried.pieces : NO_TRIES
  const { solo, stale } = useSolo(props, key, tries)
  const worn = useMemo(
    () => account.artifacts.filter(({ location }) => location === wielderKey(key)),
    [account, key],
  )
  const member = solo?.member
  const kept = gear.kept.includes(key)
  const suggested = member && !kept ? suggestedFive(member) : worn
  const five = tries.reduce(withPiece, suggested)
  const at = (pieces: readonly Artifact[], slot: string) =>
    pieces.find(({ slotKey }) => slotKey === slot)
  const swaps = SLOTS.filter(slot => at(worn, slot) !== at(five, slot)).length
  const builds = buildsOf(gear, key)
  const next = solo?.tried?.next ?? member?.next
  const restore = () => setTried(null)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-(--separator) border-t pt-3">
        <LabeledSelect
          label={text.gear.team.build}
          value={pickedBy(gear, key)}
          options={buildOptions(gear, key)}
          onChange={by => pickBuild(key, by)}
        />
        <Button variant="tertiary" onPress={() => useGearViewStore.getState().showBuilds(key)}>
          {text.gear.team.editBuilds}
        </Button>
        <Tip content={t.lendHint} className="contents">
          <CheckboxField
            checked={lend}
            label={t.lend}
            onChange={useGearViewStore.getState().setLend}
          />
        </Tip>
        <Tip content={text.gear.team.expectedHint} className="contents">
          <CheckboxField
            checked={expected}
            label={text.gear.team.expected}
            onChange={useGearViewStore.getState().setExpected}
          />
        </Tip>
        {member && !kept && five.some(piece => !worn.includes(piece)) && (
          <div className="ml-auto flex items-center gap-2">
            <EquipButton characterKey={key} picks={five} isDisabled={stale} look="main" />
          </div>
        )}
      </div>
      {solo && member && (
        <>
          <SoloVerdict solo={solo} swaps={swaps} own={tries.length} onRestore={restore} />
          {member.short && (
            <p className="text-[12px] text-(--warn)">
              {member.by === CURRENT ? text.gear.team.shortKept : text.gear.team.short}
            </p>
          )}
          {member.closest && !kept && (
            <NoMatchLine closest={member.closest} limits={member.limits} characterKey={key} />
          )}
          {tries.length === 0 && (
            <ChoiceBox member={member} builds={builds} keptLine={t.keptLine} />
          )}
        </>
      )}
      <div className="grid items-start gap-3 min-[1180px]:grid-cols-[minmax(0,1fr)_264px]">
        <SoloSlots
          characterKey={key}
          solo={solo}
          worn={worn}
          five={five}
          tries={tries}
          isFixed={kept}
          onTry={(artifact, isSuggested) =>
            setTried({
              pieces: isSuggested
                ? tries.filter(each => each.slotKey !== artifact.slotKey)
                : withPiece(tries, artifact),
              for: basis,
            })
          }
        />
        {member && (
          <StatsCompare
            characterKey={key}
            now={member.now}
            next={swaps === 0 ? undefined : next}
            useful={member.useful}
            erFloor={member.erFloor}
          />
        )}
      </div>
    </>
  )
}
