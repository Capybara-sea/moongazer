// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { buildsOf, CURRENT } from "@/domain/gear"
import { aheadAlone } from "@/domain/gearSolo"
import { type Group, suggestedFive } from "@/domain/gearTeam"
import { placeInTier } from "@/domain/gearTiers"
import { type Artifact, SLOTS, type SlotKey } from "@/domain/good"
import { characterData } from "@/domain/names"
import { text } from "@/i18n"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { ChoiceBox, KeepChoice } from "./ChoiceBox"
import { kindName, sizeText } from "./changes"
import { EquipButton } from "./EquipButton"
import { entryName } from "./names"
import { NoMatchLine } from "./Readings"
import { SlotRow } from "./SlotRow"
import { StatsCompare } from "./StatsCompare"
import type { Listed } from "./teamGroups"
import { type GearProps, useAlone } from "./useSolo"

const t = text.gear.team

type Props = GearProps & {
  listed: Listed
  group: Group
  /** The character each piece picked goes to. */
  givenTo: ReadonlyMap<Artifact, string>
  /** Whether the suggestions are not of what is asked for now. */
  stale: boolean
}

/** A character of the list opened: its five pieces and stats before and after, and what to do. */
export function TeamDetails({ listed, group, givenTo, stale, ...props }: Props) {
  const { gear } = props
  const { member, by, ceded } = listed
  const { character, now, next, kept, closest } = member
  const { key } = character
  const builds = buildsOf(gear, key)
  const worn = member.worn.map(({ artifact }) => artifact)
  const five = group === "stay" ? worn : suggestedFive(member)
  const changes = SLOTS.some(slot => at(worn, slot) !== at(five, slot))
  const alone = useAlone(props, kept ? undefined : key)
  const ahead = alone && aheadAlone(member, alone)
  const reason =
    ceded && next && by !== undefined
      ? t.cededLine(kindName(next.kind), sizeText(next.kind, by))
      : undefined
  const boxed = kept || listed.lower
  return (
    <div className="mb-2 flex flex-col gap-3 rounded-[12px] border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="mr-1 font-semibold text-[14px]">
          {entryName((next ?? now).title ?? (next ?? now).entry)}
        </strong>
        {!boxed && !closest && group !== "stay" && <KeepChoice member={member} builds={builds} />}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {worn.length === 0 && (
            <Button variant="tertiary" size="sm" onPress={() => leave(key)}>
              {t.remove}
            </Button>
          )}
          <Button
            variant="tertiary"
            size="sm"
            onPress={() => useGearViewStore.getState().showSolo(key)}
          >
            {t.toSolo}
          </Button>
          {five.some(piece => !worn.includes(piece)) && (
            <EquipButton characterKey={key} picks={five} isDisabled={stale} />
          )}
        </div>
      </div>
      {member.short && (
        <p className="text-[12px] text-(--warn)">{member.by === CURRENT ? t.shortKept : t.short}</p>
      )}
      {closest && !kept && (
        <NoMatchLine closest={closest} limits={member.limits} characterKey={key} />
      )}
      {boxed && <ChoiceBox member={member} builds={builds} keptLine={t.keptLine} reason={reason} />}
      {ahead !== undefined && (
        <p className="tabular text-[12px] text-muted">{t.alone(sizeText(now.kind, ahead))}</p>
      )}
      <div className="grid items-start gap-3 min-[1180px]:grid-cols-[minmax(0,1fr)_264px]">
        <section
          aria-label={text.gear.pieces.list}
          className="glass-inset flex min-w-0 flex-col rounded-[12px] bg-surface-secondary px-3 py-1"
        >
          {SLOTS.map(slot => {
            const old = at(worn, slot)
            const best = at(five, slot)
            const stays = old === best
            return (
              <div key={slot} className="border-(--separator) border-t first:border-t-0">
                <SlotRow
                  slot={slot}
                  characterKey={key}
                  old={old}
                  next={best}
                  note={!stays && <GoesTo piece={old} from={key} givenTo={givenTo} />}
                  // One not advised may go to a character after it.
                  nextNote={<GoesTo piece={best} from={key} givenTo={givenTo} />}
                >
                  <span className={stays ? "text-muted" : "font-semibold"}>
                    {stays ? text.gear.pieces.stays : text.gear.pieces.swap}
                  </span>
                </SlotRow>
              </div>
            )
          })}
        </section>
        <StatsCompare
          characterKey={key}
          now={now}
          next={changes ? next : undefined}
          useful={member.useful}
          erFloor={member.erFloor}
        />
      </div>
    </div>
  )
}

const at = (pieces: readonly Artifact[], slot: SlotKey) =>
  pieces.find(({ slotKey }) => slotKey === slot)

/** Takes a character out of its tier: wearing nothing, it is then left out. */
const leave = (key: string) =>
  useGearStore.getState().change(data => ({ ...data, tiers: placeInTier(data.tiers, key, null) }))

type GoesToProps = { piece?: Artifact; from: string; givenTo: ReadonlyMap<Artifact, string> }

/** The character a piece goes to, when it is another. */
function GoesTo({ piece, from, givenTo }: GoesToProps) {
  const to = piece && givenTo.get(piece)
  if (to === undefined || to === from) return null
  return <span className="text-[12px] text-muted">{t.givenTo(characterData(to).name)}</span>
}
