// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ArrowRight, ChevronRight } from "lucide-react"
import { CheckboxField } from "@/components/CheckboxField"
import { Fold } from "@/components/Fold"
import { LabeledSelect } from "@/components/LabeledSelect"
import { ScoreBullet } from "@/components/ScoreBullet"
import { ScoreChange } from "@/components/ScoreChange"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { upgradesLeft } from "@/domain/artifactValue"
import {
  ANY,
  BY_WEIGHTS,
  buildNeed,
  buildsOf,
  CURRENT,
  type GearBuild,
  type GearData,
  rangesOf,
  wearsSets,
} from "@/domain/gear"
import { type GearPick, type MemberGear, swaps, total, type Waiting } from "@/domain/gearTeam"
import { type Artifact, SLOTS } from "@/domain/good"
import { characterData } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { EquipButton } from "./EquipButton"
import { Face, Piece, PieceIcon, PieceLine } from "./Face"
import { buildName, byName, entryName } from "./names"
import { Change, DrawbackLine, DrawbackTag, NoMatchLine, PanelLine, Scores } from "./Readings"
import { TIER_TONES } from "./tiers"

const t = text.gear.team
/** The score at the end of a character's bar: about what five of the best pieces score. */
const SCALE = 300

type Props = {
  /** Without a suggestion before the first is worked out. */
  member: MemberGear | Waiting
  gear: GearData
  /** The character each piece picked goes to. */
  givenTo?: ReadonlyMap<Artifact, string>
  /** Whether the suggestions are not of what is asked for now. */
  stale: boolean
  expected: boolean
  open: boolean
  onToggle: () => void
  /** The tier the character is ranked in; -1 for none. */
  tier: number
  onRemove: () => void
}

/**
 * One character of the list: how much more it does with the pieces suggested, what they score as a
 * bar, and the five slots with the ones to change marked. Opened, each slot's piece beside the
 * one suggested, and how the character is geared.
 */
export function TeamRow(props: Props) {
  const { member, gear, open, onToggle, tier } = props
  const { character, worn, kept } = member
  const { picks, by, now: reading, next, closest, unadvised, ...goal } = suggested(member)
  const { key } = character
  const { name } = characterData(key)
  const builds = buildsOf(gear, key)
  const picked = Object.hasOwn(gear.picked, key) ? gear.picked[key] : undefined
  const plan = kept
    ? t.kept
    : [
        byName(by ?? pickedBy(picked, builds), builds),
        reading && entryName(reading.title ?? BY_WEIGHTS),
      ]
        .filter(Boolean)
        .join(" \u00b7 ")
  const now = total(worn)
  const best = picks ? total(picks) : now
  const changes = kept || !picks ? 0 : swaps({ worn, picks }).length
  const panel = `gear-row-${key}`
  return (
    <li className="glass flex flex-col rounded-[16px] border border-border bg-surface">
      <div className="flex items-center gap-1 py-2 pr-3 pl-1.5">
        <span className="flex w-8 flex-none justify-center">
          {tier >= 0 && (
            <span
              className={cn(
                "rounded-[6px] px-1 font-semibold text-[11px] leading-4",
                TIER_TONES[tier],
              )}
            >
              {text.gear.priority.tier(tier)}
            </span>
          )}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          aria-label={t.details(name)}
          onClick={onToggle}
          className="grid min-w-0 flex-1 cursor-pointer grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] items-center gap-x-4 rounded-[12px] py-0.5 pr-1 pl-1 text-left focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 min-[1180px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)_auto]"
        >
          <span className="flex min-w-0 items-center gap-3">
            <Face characterKey={key} className="size-10 text-[14px]" />
            <span className="flex min-w-0 flex-col">
              <Tip
                whenCut
                content={name}
                className="truncate font-semibold text-[14px] leading-[1.4]"
              >
                {name}
              </Tip>
              <Tip whenCut content={plan} className="truncate text-[12px] text-muted">
                {plan}
              </Tip>
            </span>
          </span>
          <span className="hidden items-center gap-1.5 min-[1180px]:flex">
            {SLOTS.map(slot => {
              const pick = (picks ?? worn).find(each => each.artifact.slotKey === slot)
              const fresh = pick && !worn.some(each => each.artifact === pick.artifact)
              return pick ? (
                <PieceIcon
                  key={slot}
                  artifact={pick.artifact}
                  className={cn(
                    "size-8 rounded-[8px] text-[12px]",
                    fresh ? "outline-2 outline-(--ok) outline-offset-1" : "opacity-45",
                  )}
                />
              ) : (
                <span
                  key={slot}
                  className="size-8 flex-none rounded-[8px] border border-(--field-border) border-dashed"
                />
              )
            })}
          </span>
          <span className="flex min-w-0 flex-col gap-1.5">
            <span className="flex min-h-6 flex-wrap items-baseline gap-x-3">
              {changes > 0 && reading && next && next.kind !== BY_WEIGHTS && (
                <Change now={reading} next={next} limits={rangesOf(goal)} characterKey={key} />
              )}
              <Scores
                now={now}
                best={changes > 0 ? best : undefined}
                main={next?.kind === BY_WEIGHTS}
              />
            </span>
            <ScoreBullet score={best} mark={changes > 0 ? now : undefined} scale={SCALE} />
          </span>
          <span className="flex items-center justify-end gap-2">
            {kept ? (
              <Tag>{t.kept}</Tag>
            ) : closest ? (
              <Tag tone="warn">{t.noMatch}</Tag>
            ) : changes > 0 ? (
              unadvised && next ? (
                <DrawbackTag next={next} characterKey={key} />
              ) : (
                <Tag tone="ok">{t.change(changes)}</Tag>
              )
            ) : (
              picks && <span className="text-[12px] text-muted">{t.same}</span>
            )}
            <ChevronRight
              aria-hidden
              className={cn("mg-fold-arrow size-3.5 flex-none text-muted", open && "rotate-90")}
            />
          </span>
        </button>
      </div>
      <Fold open={open} id={panel} className="flex flex-col gap-3 px-5 pb-4">
        <Details {...props} picked={picked} />
      </Fold>
    </li>
  )
}

/** What a character is geared by: the player's pick while it is there, else its first build. */
function pickedBy(picked: string | undefined, builds: readonly GearBuild[]) {
  if (picked === CURRENT || picked === ANY) return picked
  return builds.find(build => build.id === picked)?.id ?? builds[0]?.id ?? ANY
}

/** What the worker adds to a character; none of it before the first result. */
function suggested(member: MemberGear | Waiting): Partial<MemberGear> {
  return member
}

/** How the character is geared, and each slot's piece beside the one suggested. */
function Details({
  member,
  gear,
  givenTo,
  expected,
  stale,
  picked,
  onRemove,
}: Props & { picked: string | undefined }) {
  const { character, worn, kept } = member
  const {
    by,
    picks,
    short,
    now: reading,
    next,
    closest,
    unadvised,
    limits,
    erFloor,
  } = suggested(member)
  const { key } = character
  const builds = buildsOf(gear, key)
  const options = [
    ...builds.map((build, index) => ({
      value: build.id,
      label: buildName(build),
      hint: index === 0 ? text.gear.defaultBuild : undefined,
    })),
    { value: CURRENT, label: text.gear.by.current },
    { value: ANY, label: text.gear.by.any },
  ]
  const value = pickedBy(picked, builds)
  const build = builds.find(each => each.id === by)
  const forSets =
    build !== undefined &&
    !wearsSets(
      worn.map(each => each.artifact),
      buildNeed(build),
    )
  const { change } = useGearStore.getState()
  const pick = (next: string) =>
    change(data => {
      const { [key]: _, ...rest } = data.picked
      // The first build needs no choice kept: it stands for none.
      return { ...data, picked: next === builds[0]?.id ? rest : { ...rest, [key]: next } }
    })
  const keep = (on: boolean) =>
    change(data => ({
      ...data,
      kept: on
        ? [...data.kept.filter(each => each !== key), key]
        : data.kept.filter(each => each !== key),
    }))
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-(--separator) border-t pt-3">
        <LabeledSelect
          label={t.build}
          value={value}
          options={options}
          onChange={pick}
          isDisabled={kept}
        />
        <Tip content={t.keepHint} className="contents">
          <CheckboxField checked={kept} label={t.kept} onChange={keep} />
        </Tip>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {worn.length === 0 && (
            <Button variant="tertiary" size="sm" onPress={onRemove}>
              {t.remove}
            </Button>
          )}
          {!kept && picks?.some(pick => !worn.some(each => each.artifact === pick.artifact)) && (
            <EquipButton
              characterKey={key}
              picks={picks.map(pick => pick.artifact)}
              isDisabled={stale}
            />
          )}
          <Button
            variant="tertiary"
            size="sm"
            onPress={() => useGearViewStore.getState().showBuilds(key)}
          >
            {t.editBuilds}
          </Button>
        </div>
      </div>
      {short && (
        <p className="text-[12px] text-(--warn)">{by === CURRENT ? t.shortKept : t.short}</p>
      )}
      {closest && !kept && <NoMatchLine closest={closest} limits={limits} characterKey={key} />}
      {unadvised && next && <DrawbackLine next={next} characterKey={key} />}
      {forSets && !unadvised && reading?.outside === 0 && next && next.value < reading.value && (
        <p className="text-[12px] text-muted">{t.forSets}</p>
      )}
      {reading && next && (
        <PanelLine
          now={reading}
          next={next}
          limits={rangesOf({ limits, erFloor })}
          characterKey={key}
        />
      )}
      {!kept && picks && (
        <div className="flex flex-col">
          <div className={cn(COLUMNS, "pb-1 text-[12px] text-muted")}>
            <span>{t.now}</span>
            <span className="w-4" />
            <span>{t.best}</span>
          </div>
          {SLOTS.map(slot => {
            const now = worn.find(each => each.artifact.slotKey === slot)
            const best = picks.find(each => each.artifact.slotKey === slot)
            if (!now && !best) return null
            // A piece that stays takes one line, so those to change stand out.
            if (now && best?.artifact === now.artifact) {
              return (
                <div key={slot} className={cn(COLUMNS, "border-(--separator) border-t py-2")}>
                  <PieceLine artifact={now.artifact} score={now.score} />
                  <ArrowRight aria-hidden className="size-4 text-muted opacity-0" />
                  <span className="text-[12px] text-muted">{t.stays}</span>
                </div>
              )
            }
            return (
              <div key={slot} className={cn(COLUMNS, "border-(--separator) border-t py-3")}>
                {now ? (
                  <Worn pick={now} expected={expected} goesTo={goesTo(now, key, givenTo)} />
                ) : (
                  <Nothing />
                )}
                <ArrowRight aria-hidden className="size-4 text-muted" />
                {!best ? (
                  <Nothing />
                ) : (
                  <Piece
                    artifact={best.artifact}
                    score={best.score}
                    expected={expected && upgradesLeft(best.artifact) > 0}
                    note={
                      // One not to be put on may go to a character after it.
                      goesTo(best, key, givenTo)
                        ? t.givenTo(goesTo(best, key, givenTo) ?? "")
                        : best.artifact.location
                          ? text.artifacts.wielder(characterData(best.artifact.location).name)
                          : text.artifacts.unequipped
                    }
                  >
                    <ScoreChange by={best.score - (now?.score ?? 0)} className="text-[12px]" />
                  </Piece>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-4"

/** The character a worn piece goes to, when it is another. */
function goesTo(pick: GearPick, key: string, givenTo?: ReadonlyMap<Artifact, string>) {
  const to = givenTo?.get(pick.artifact)
  return to === undefined || to === key ? undefined : characterData(to).name
}

function Worn({ pick, expected, goesTo }: { pick: GearPick; expected: boolean; goesTo?: string }) {
  return (
    <Piece
      artifact={pick.artifact}
      score={pick.score}
      expected={expected && upgradesLeft(pick.artifact) > 0}
      note={goesTo && t.givenTo(goesTo)}
    />
  )
}

function Nothing() {
  return <span className="text-[13px] text-muted">{t.slotEmpty}</span>
}
