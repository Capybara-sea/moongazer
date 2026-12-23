// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import { FilterChip } from "@/components/FilterChip"
import { Fold } from "@/components/Fold"
import { GameIcon } from "@/components/GameIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Segmented } from "@/components/Segmented"
import { Tag } from "@/components/Tag"
import type { Account } from "@/domain/account"
import { elementOf } from "@/domain/builds"
import { ELEMENTS } from "@/domain/elements"
import {
  type GearBuild,
  type GearData,
  goalOf,
  MAIN_OPTIONS,
  MAIN_SLOTS,
  type MainSlot,
  rangesOf,
  weightsOf,
} from "@/domain/gear"
import type { BuildGoals } from "@/domain/gearTeamSearch"
import type { Artifact, Character } from "@/domain/good"
import { lookup, statName } from "@/domain/names"
import { lang, text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { EditRow, GoalEditor } from "./GoalEditor"
import { setName } from "./names"
import { WeightsEditor } from "./WeightsEditor"

const t = text.gear.builds
const MODES = ["any", "four", "two"] as const
type Mode = (typeof MODES)[number]
const byName = new Intl.Collator(lang).compare

type Props = {
  account: Account
  gear: GearData
  character: Character
  /** The build in use; none while the character is geared by none of them. */
  build: GearBuild | undefined
  /** What to say then. */
  unused: string
  /** What the builds go by, and the entries there are; none until known. */
  goals: BuildGoals | undefined
  /** The pieces the character wears. */
  worn: readonly Artifact[]
  onChange: (build: GearBuild) => void
  onDelete: () => void
  /** Puts the default builds back; none while they are there. */
  onRestore?: () => void
}

/** The build in use, each part of it to change; every change is saved at once. */
export function BuildEditor(props: Props) {
  const { account, gear, character, build, unused, goals, worn } = props
  const { onChange, onDelete, onRestore } = props
  const { key } = character
  const [advanced, setAdvanced] = useState(false)
  const goal = build && goals?.builds[build.id]
  const asked = goalOf(character, build)
  const actions = (
    <div className="ml-auto flex gap-1.5">
      {onRestore && (
        <Button variant="tertiary" className="btn-s" onPress={onRestore}>
          {t.restore}
        </Button>
      )}
      {build && (
        <Button variant="tertiary" className="btn-s" onPress={onDelete}>
          {t.delete}
        </Button>
      )}
    </div>
  )
  return (
    <section
      aria-label={t.editor}
      className="glass-inset flex min-w-0 flex-col rounded-[12px] bg-surface-secondary px-3 py-1.5"
    >
      {build ? (
        <>
          <EditRow label={t.name}>
            <input
              aria-label={t.name}
              value={build.name}
              placeholder={t.namePlaceholder}
              maxLength={40}
              onChange={e => onChange({ ...build, name: e.currentTarget.value })}
              className="mg-field h-7 min-w-[120px] max-w-[260px] flex-1 rounded-[8px] border bg-(--field-background) px-2.5 text-[13px] text-foreground outline-none placeholder:text-muted"
            />
            {actions}
          </EditRow>
          <SetsRow build={build} account={account} worn={worn} onChange={onChange} />
          {MAIN_SLOTS.map(slot => (
            <MainsRow key={slot} slot={slot} build={build} characterKey={key} onChange={onChange} />
          ))}
          {goals && goal && (
            <GoalEditor
              build={build}
              goal={goal}
              entries={goals.entries}
              characterKey={key}
              limits={rangesOf(asked)}
              floorFrom={asked.floorFrom}
              onChange={onChange}
            />
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2 py-2 text-[13px] text-muted">
          <p>{unused}</p>
          {actions}
        </div>
      )}
      <button
        type="button"
        aria-expanded={advanced}
        aria-controls="gear-advanced"
        onClick={() => setAdvanced(!advanced)}
        className="-mx-2 my-0.5 flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-2 text-left text-[13px] text-muted transition-colors duration-150 hover:bg-default hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none"
      >
        <ChevronRight
          aria-hidden
          className={cn("mg-fold-arrow size-3.5 flex-none", advanced && "rotate-90")}
        />
        {t.advanced}
        {weightsOf(gear, key) && <Tag tone="accent">{t.customWeights}</Tag>}
      </button>
      <Fold open={advanced} id="gear-advanced" className="flex flex-col gap-3 pb-2">
        <WeightsEditor account={account} gear={gear} character={character} />
      </Fold>
    </section>
  )
}

type PartProps = { build: GearBuild; onChange: (build: GearBuild) => void }

/** The sets a build asks for: any, one for four pieces, or two for two each. */
function SetsRow({
  build,
  account: { artifacts },
  worn,
  onChange,
}: PartProps & Pick<Props, "account" | "worn">) {
  const [first, second] = build.sets
  const mode: Mode = !first ? "any" : second ? "two" : "four"
  const owned = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { setKey } of artifacts) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
    return counts
  }, [artifacts])
  const keys = [...new Set([...owned.keys(), ...build.sets])].sort((a, b) =>
    byName(setName(a), setName(b)),
  )
  const options = keys.map(key => ({
    value: key,
    label: setName(key),
    hint: formatNumber(owned.get(key) ?? 0),
    icon: (
      <span aria-hidden className="contents">
        <GameIcon
          icon={lookup("artifactSets", key).icon}
          label={setName(key)}
          className="size-full bg-(--gold-bg) text-(--gold-fg) text-[11px]"
        />
      </span>
    ),
  }))
  /** The set a build starts with: the one the character wears the most of, else the first. */
  const usual = () => {
    const counts = new Map<string, number>()
    for (const { setKey } of worn) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? keys[0]
  }
  const setMode = (next: Mode) => {
    const one = first ?? usual()
    if (next === "any" || !one) return onChange({ ...build, sets: [] })
    if (next === "four") return onChange({ ...build, sets: [one] })
    onChange({ ...build, sets: [one, second ?? keys.find(key => key !== one) ?? one] })
  }
  const width = lang === "en" ? "w-72 max-w-full" : "w-44 max-w-full"
  const pieces = build.sets.reduce((sum, key) => sum + (owned.get(key) ?? 0), 0)
  return (
    <EditRow label={t.sets}>
      <Segmented
        label={t.modeLabel}
        value={mode}
        options={MODES.map(value => ({ value, label: t.modes[value] }))}
        onPick={setMode}
        size="s"
        className="bg-surface"
      />
      {first && (
        <LabeledSelect
          label={t.first}
          mark={false}
          size="s"
          value={first}
          options={options}
          onChange={value => onChange({ ...build, sets: second ? [value, second] : [value] })}
          className={width}
        />
      )}
      {first && second && (
        <LabeledSelect
          label={t.second}
          mark={false}
          size="s"
          value={second}
          options={options}
          onChange={value => onChange({ ...build, sets: [first, value] })}
          className={width}
        />
      )}
      {first && (
        <span className="tabular text-[12px] text-muted">{t.owned(formatNumber(pieces))}</span>
      )}
    </EditRow>
  )
}

/** The main stats a slot may have; DMG of elements not the character's own only once asked for. */
function MainsRow({
  slot,
  build,
  characterKey,
  onChange,
}: PartProps & { slot: MainSlot; characterKey: string }) {
  const [everyOne, setEveryOne] = useState(false)
  const picked = build.mains[slot]
  const own = elementOf(characterKey)
  const others = ELEMENTS.filter(element => element !== own).map(element => `${element}_dmg_`)
  const shown = MAIN_OPTIONS[slot].filter(
    stat => everyOne || picked.includes(stat) || !others.includes(stat),
  )
  const set = (stats: string[]) => onChange({ ...build, mains: { ...build.mains, [slot]: stats } })
  return (
    <EditRow label={text.game.slots[slot]}>
      <FilterChip size="s" pressed={picked.length === 0} onPress={() => set([])}>
        {t.anyMain}
      </FilterChip>
      {shown.map(stat => {
        const pressed = picked.includes(stat)
        return (
          <FilterChip
            key={stat}
            size="s"
            pressed={pressed}
            onPress={() => set(pressed ? picked.filter(each => each !== stat) : [...picked, stat])}
          >
            {statName(stat)}
          </FilterChip>
        )
      })}
      {shown.length < MAIN_OPTIONS[slot].length && (
        <Button
          variant="ghost"
          className="btn-s text-muted hover:text-foreground"
          onPress={() => setEveryOne(true)}
        >
          {t.otherElements}
        </Button>
      )}
    </EditRow>
  )
}
