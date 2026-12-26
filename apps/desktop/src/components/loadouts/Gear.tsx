// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Check, Lock } from "lucide-react"
import { CheckboxField } from "@/components/CheckboxField"
import { GameIcon } from "@/components/GameIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { iconTone } from "@/components/RarityChip"
import { formatStat, mainStatValue } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { type Profile, scoreMain } from "@/domain/loadouts/profiles"
import { groupedCharacters, type Member } from "@/domain/loadouts/roster"
import { pieceScore, setFactor } from "@/domain/loadouts/score"
import { artifactIcon, lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts
type CharacterPickerProps = {
  characters: readonly Member[]
  value: string
  onChange: (key: string) => void
  prompt?: string
  label?: string
}
export function CharacterPicker({
  characters,
  value,
  onChange,
  prompt,
  label,
}: CharacterPickerProps) {
  const favorites = useLoadoutStore(s => s.settings.favorites)
  const withLevels = characters.some(c => c.level !== undefined)
  const items = groupedCharacters(characters, favorites).map(({ member: { key, level }, tier }) => {
    const { name, icon } = lookup("characters", key)
    return {
      value: key,
      label: name,
      group: tier ? t.tiers[tier] : withLevels ? t.unowned : undefined,
      hint: level === undefined ? (tier ? t.unowned : undefined) : String(level),
      icon: <GameIcon icon={icon} label={name} className="size-full" />,
    }
  })
  const options = prompt ? [{ value: "", label: prompt }, ...items] : items
  return (
    <LabeledSelect
      label={label ?? t.select}
      value={value}
      options={options}
      onChange={onChange}
      className="w-60 max-w-full"
    />
  )
}

export function SearchFilters() {
  const search = useLoadoutStore(s => s.search)
  const { filter } = useLoadoutStore.getState()
  return (
    <div className="flex flex-wrap gap-2">
      <CheckboxField
        label={t.max}
        checked={search.maxLevel}
        onChange={maxLevel => filter({ search: { ...search, maxLevel } })}
      />
      <CheckboxField
        label={t.borrow}
        checked={search.borrow}
        onChange={borrow => filter({ search: { ...search, borrow } })}
      />
    </div>
  )
}

type Props = {
  piece: Artifact
  profile?: Profile
  kept?: boolean
  compact?: boolean
  byScore?: boolean
}
export function Gear({ piece, profile, kept, compact, byScore }: Props) {
  const { slotKey, setKey, level, rarity, location, mainStatKey } = piece
  const name = lookup("artifactSets", setKey).name
  const main = mainStatValue(rarity, mainStatKey, level)
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <GameIcon
        icon={artifactIcon(setKey, slotKey)}
        label={name}
        className={cn("size-10 shrink-0 rounded-[9px] text-[14px]", iconTone(rarity))}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-1.5 font-medium text-[13px]">
          {name} <span className="tabular text-muted">+{level}</span>
          {piece.lock && <Lock aria-label={text.artifacts.locked} className="size-3 text-muted" />}
          {kept && <Check aria-label={t.unchanged} className="size-4 text-accent" />}
          {byScore && profile && scoreMain(piece, profile) === "fallback" && (
            <span className="text-[12px] text-(--warn)">{t.fallbackMain}</span>
          )}
          {profile && setFactor(piece, profile) < 1 && (
            <span className="text-[12px] text-muted">{t.off}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-x-2 text-[12px] text-muted">
          <span>{text.game.slots[slotKey]}</span>
          <span>
            {statName(mainStatKey)} {main === undefined ? "" : formatStat(mainStatKey, main)}
          </span>
          {location && <span>{text.artifacts.wielder(lookup("characters", location).name)}</span>}
        </div>
        {!compact && (
          <div className="flex flex-wrap gap-x-2 text-[12px]">
            {[...piece.substats, ...piece.unactivatedSubstats].map((s, i) => (
              <span
                key={s.key}
                className={cn("tabular", profile && !profile.weights[s.key] && "text-muted")}
              >
                {statName(s.key)} {formatStat(s.key, s.value)}
                {i >= piece.substats.length && text.artifacts.pending}
              </span>
            ))}
          </div>
        )}
      </div>
      {profile && (
        <span className="tabular text-right font-semibold text-[15px] text-accent">
          {pieceScore(piece, profile.weights).toFixed(1)}
        </span>
      )}
    </div>
  )
}
