// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Pencil, Trash2 } from "lucide-react"
import { FilterChip } from "@/components/FilterChip"
import { Fold } from "@/components/Fold"
import { GameIcon } from "@/components/GameIcon"
import { GlyphIcon } from "@/components/GlyphIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Segmented } from "@/components/Segmented"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { type GearBuild, LIMIT_STATS, type Limits, MAIN_OPTIONS, MAIN_SLOTS } from "@/domain/gear"
import type { BuildGoals } from "@/domain/gearTeamSearch"
import { type Artifact, SLOT_ICONS } from "@/domain/good"
import { lookup, statName, statShort } from "@/domain/names"
import { lang, text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { EditRow, GoalEditor } from "./GoalEditor"
import { buildName, entryName, limitText, setName } from "./names"

const t = text.gear.builds
const MODES = ["any", "four", "two"] as const
type Mode = (typeof MODES)[number]
const INPUT =
  "mg-field h-9 min-w-0 flex-1 rounded-[8px] border bg-(--field-background) px-2.5 text-[13px] text-foreground outline-none placeholder:text-muted"
const byName = new Intl.Collator(lang).compare

type Props = {
  build: GearBuild
  /** Whether it is the one used while the player picks none. */
  isDefault: boolean
  /** How many pieces of each set the account has. */
  owned: ReadonlyMap<string, number>
  /** The pieces the character wears. */
  worn: readonly Artifact[]
  /** What it goes by, and the entries there are; none until known. */
  goals: BuildGoals | undefined
  characterKey: string
  /** The ranges it asks for, the default's included. */
  limits: Limits
  editing: boolean
  onEdit: (editing: boolean) => void
  onChange: (build: GearBuild) => void
  onDelete: () => void
}

/**
 * One build: its sets as icons, its name, the main stats it asks for, and what its pieces are
 * compared by. Opened, each of them can be changed; every change is saved at once.
 */
export function BuildCard(props: Props) {
  const { build, isDefault, owned, worn, goals, characterKey, limits } = props
  const { editing, onEdit, onChange, onDelete } = props
  const name = buildName(build)
  const goal = goals?.builds[build.id]
  const pieces = build.sets.reduce((sum, key) => sum + (owned.get(key) ?? 0), 0)
  return (
    <div className="flex flex-col py-3">
      <div className="flex items-center gap-3">
        <span className="flex flex-none -space-x-2">
          {build.sets.length === 0 ? (
            <span className="size-10 rounded-[8px] border border-(--field-border) border-dashed" />
          ) : (
            build.sets.map((key, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a set may be named twice
              <SetIcon key={index} setKey={key} />
            ))
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <Tip
              whenCut
              content={name}
              className="truncate font-semibold text-[14px] leading-[1.4]"
            >
              {name}
            </Tip>
            {isDefault && <Tag tone="accent">{text.gear.defaultBuild}</Tag>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            {MAIN_SLOTS.map(slot => (
              <span key={slot} className="flex items-center gap-1">
                <Tip content={text.game.slots[slot]} className="flex flex-none text-muted">
                  <GlyphIcon icon={SLOT_ICONS[slot]} className="size-4" />
                  <span className="sr-only">{text.game.slots[slot]}</span>
                </Tip>
                {build.mains[slot].length === 0 ? (
                  <span className="text-muted">{t.anyMain}</span>
                ) : (
                  build.mains[slot].map(stat => <Tag key={stat}>{statShort(stat)}</Tag>)
                )}
              </span>
            ))}
            {goal && <span className="text-muted">{entryName(goal.entry)}</span>}
            {LIMIT_STATS.map(stat => {
              const range = limitText(stat, limits[stat] ?? {}, characterKey)
              return (
                range && (
                  <span key={stat} className="text-muted">
                    {range}
                  </span>
                )
              )
            })}
          </div>
        </div>
        {build.sets.length > 0 && (
          <span className="tabular flex-none text-[12px] text-muted max-[700px]:hidden">
            {t.owned(formatNumber(pieces))}
          </span>
        )}
        <Tip content={editing ? t.done : t.edit(name)} className="flex flex-none">
          <Button
            variant="ghost"
            isIconOnly
            aria-label={t.edit(name)}
            aria-expanded={editing}
            onPress={() => onEdit(!editing)}
            className="btn-s min-w-0 flex-none text-muted hover:text-foreground"
          >
            <Pencil aria-hidden size={15} />
          </Button>
        </Tip>
        <Tip content={t.delete(name)} className="flex flex-none">
          <Button
            variant="ghost"
            isIconOnly
            aria-label={t.delete(name)}
            onPress={onDelete}
            className="btn-s min-w-0 flex-none text-muted hover:text-(--err)"
          >
            <Trash2 aria-hidden size={15} />
          </Button>
        </Tip>
      </div>
      <Fold open={editing} className="flex flex-col gap-3 pt-3 pb-1 pl-[52px]">
        <Editor build={build} owned={owned} worn={worn} onChange={onChange} />
        {goals && goal && (
          <GoalEditor
            build={build}
            goal={goal}
            entries={goals.entries}
            characterKey={characterKey}
            limits={limits}
            onChange={onChange}
          />
        )}
        <Button variant="tertiary" size="sm" className="self-start" onPress={() => onEdit(false)}>
          {t.done}
        </Button>
      </Fold>
    </div>
  )
}

function SetIcon({ setKey }: { setKey: string }) {
  return (
    <span aria-hidden className="contents">
      <GameIcon
        icon={lookup("artifactSets", setKey).icon}
        label={setName(setKey)}
        className="size-10 flex-none rounded-[8px] border border-border bg-(--gold-bg) text-(--gold-fg) text-[14px]"
      />
    </span>
  )
}

type EditorProps = Pick<Props, "build" | "owned" | "worn" | "onChange">

function Editor({ build, owned, worn, onChange }: EditorProps) {
  const [first, second] = build.sets
  const mode: Mode = !first ? "any" : second ? "two" : "four"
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
  const toggle = (slot: (typeof MAIN_SLOTS)[number], stat: string) => {
    const list = build.mains[slot]
    const next = list.includes(stat) ? list.filter(each => each !== stat) : [...list, stat]
    onChange({ ...build, mains: { ...build.mains, [slot]: next } })
  }
  const width = lang === "en" ? "w-72" : "w-56"
  return (
    <>
      <EditRow label={t.name}>
        <input
          aria-label={t.name}
          value={build.name}
          placeholder={t.namePlaceholder}
          maxLength={40}
          onChange={e => onChange({ ...build, name: e.currentTarget.value })}
          className={`${INPUT} max-w-[320px]`}
        />
      </EditRow>
      <EditRow label={t.sets}>
        <Segmented
          label={t.modeLabel}
          value={mode}
          options={MODES.map(value => ({ value, label: t.modes[value] }))}
          onPick={setMode}
        />
        {first && (
          <LabeledSelect
            label={t.first}
            value={first}
            options={options}
            onChange={value => onChange({ ...build, sets: second ? [value, second] : [value] })}
            className={width}
          />
        )}
        {first && second && (
          <LabeledSelect
            label={t.second}
            value={second}
            options={options}
            onChange={value => onChange({ ...build, sets: [first, value] })}
            className={width}
          />
        )}
      </EditRow>
      {MAIN_SLOTS.map(slot => (
        <EditRow key={slot} label={`${text.game.slots[slot]} · ${t.mains}`}>
          <FilterChip
            pressed={build.mains[slot].length === 0}
            onPress={() => onChange({ ...build, mains: { ...build.mains, [slot]: [] } })}
          >
            {t.anyMain}
          </FilterChip>
          {MAIN_OPTIONS[slot].map(stat => (
            <FilterChip
              key={stat}
              pressed={build.mains[slot].includes(stat)}
              onPress={() => toggle(slot, stat)}
            >
              {statName(stat)}
            </FilterChip>
          ))}
        </EditRow>
      ))}
    </>
  )
}
