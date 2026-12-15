// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { TickBox } from "@/components/CheckboxField"
import { ClearFilters } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { GlyphIcon } from "@/components/GlyphIcon"
import { iconTone } from "@/components/RarityChip"
import { useTip } from "@/components/Tip"
import { UNKNOWN_ICON } from "@/domain/customCharacter"
import { ELEMENT_ICONS, ELEMENTS, WEAPON_TYPE_ICONS, WEAPON_TYPES } from "@/domain/elements"
import { characterData, lookup } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { type Filters, type Option, RARITIES } from "./addOptions"

const t = text.planner

type Props = {
  kind: "character" | "weapon"
  options: readonly Option[]
  filters: Filters
  onFilters: (filters: Filters) => void
  /** Puts the filters and the search back, offered when they leave nothing; none when none is set. */
  onClear?: () => void
  /** The tile for one not out yet, first whatever the filters; none when replacing one. */
  onCustom?: () => void
  /** The ids picked so far, when several can be; a pick then only marks its tile. */
  picked?: ReadonlySet<string>
  onPick: (option: Option) => void
}

/** The filters, then a tile per character or weapon. */
export function GoalPicker(props: Props) {
  const { kind, options, filters, onFilters, onClear, onCustom, picked, onPick } = props
  const set = (change: Partial<Filters>) => onFilters({ ...filters, ...change })
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {kind === "character" && (
          <ChipGroup
            label={t.filters.element}
            value={filters.element}
            options={ELEMENTS.map(element => ({
              value: element,
              label: text.game.elementLong(text.game.elements[element]),
              icon: ELEMENT_ICONS[element],
            }))}
            onChange={element => set({ element })}
          />
        )}
        <ChipGroup
          label={t.filters.rarity}
          value={filters.rarity}
          options={RARITIES[kind].map(rarity => ({
            value: rarity,
            label: text.game.rarity(rarity),
          }))}
          onChange={rarity => set({ rarity })}
        />
        <ChipGroup
          label={t.filters.weapon}
          value={filters.weapon}
          options={WEAPON_TYPES.map(type => ({
            value: type,
            label: text.game.weaponTypes[type],
            glyph: WEAPON_TYPE_ICONS[type],
          }))}
          onChange={weapon => set({ weapon })}
        />
      </div>
      <ul className="grid h-[52vh] grid-cols-[repeat(auto-fill,minmax(100px,1fr))] content-start gap-1.5 overflow-y-auto pr-1 [scrollbar-gutter:stable]">
        {onCustom && (
          <Tile
            name={t.addCustom[kind]}
            icon={UNKNOWN_ICON}
            placeholder="?"
            talents={kind === "character" ? "" : undefined}
            onPick={onCustom}
          />
        )}
        {options.length === 0 && (
          <li className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-muted">
            {t.noMatch}
            {onClear && <ClearFilters onPress={onClear} />}
          </li>
        )}
        {options.map(option => (
          <Tile
            key={option.id}
            name={option.name}
            icon={option.icon}
            rarity={option.rarity}
            note={option.note}
            detail={option.detail}
            talents={option.talents}
            badge={option.wielder ? <Wielder wielder={option.wielder} /> : undefined}
            picked={picked?.has(option.id)}
            onPick={() => onPick(option)}
          />
        ))}
      </ul>
    </>
  )
}

type ChipGroupProps<T> = {
  label: string
  value: T | null
  options: readonly { value: T; label: string; icon?: string; glyph?: string }[]
  onChange: (value: T | null) => void
}

/** One filter: "all", then a chip per value; one with an icon shows the icon alone. */
function ChipGroup<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: ChipGroupProps<T>) {
  return (
    <fieldset aria-label={label} className="flex flex-wrap gap-1">
      <FilterChip pressed={value === null} onPress={() => onChange(null)} className="h-7 px-2.5">
        {t.all}
      </FilterChip>
      {options.map(option =>
        option.icon ? (
          <FilterChip
            key={option.value}
            pressed={value === option.value}
            onPress={() => onChange(option.value)}
            label={option.label}
            className="h-7 w-7 justify-center px-0"
          >
            <span aria-hidden>
              <GameIcon
                icon={option.icon}
                label={option.label}
                className="size-4 text-[10px]"
                glyph
              />
            </span>
          </FilterChip>
        ) : (
          <FilterChip
            key={option.value}
            pressed={value === option.value}
            onPress={() => onChange(option.value)}
            className="h-7 px-2.5"
          >
            {option.glyph && <GlyphIcon icon={option.glyph} className="size-4" />}
            {option.label}
          </FilterChip>
        ),
      )}
    </fieldset>
  )
}

type TileProps = {
  name: string
  icon?: string
  placeholder?: string
  rarity?: number
  note?: string
  detail?: string
  /** A line under the note, kept empty so tiles line up; none for weapons. */
  talents?: string
  badge?: ReactNode
  /** Whether it is picked, when several can be. */
  picked?: boolean
  onPick: () => void
}

function Tile(props: TileProps) {
  const { name, icon, placeholder, rarity, note, detail, talents, badge, picked, onPick } = props
  const more = [detail ?? note, talents].filter(Boolean).join(" · ")
  const tip = useTip<HTMLLIElement>(
    <>
      <span className="font-semibold">{name}</span>
      {more && <span>{more}</span>}
    </>,
  )
  return (
    <li
      {...tip.props}
      // Not drawn out of view; the margin keeps the focus ring, which that would cut off.
      className={cn(
        "[content-visibility:auto] [overflow-clip-margin:4px]",
        talents === undefined
          ? "[contain-intrinsic-size:auto_145px]"
          : "[contain-intrinsic-size:auto_165px]",
      )}
    >
      <button
        type="button"
        aria-description={detail}
        aria-pressed={picked}
        onClick={onPick}
        className={cn(
          "group flex w-full cursor-pointer flex-col items-center gap-1 rounded-[12px] p-1.5 transition-colors duration-150 motion-reduce:transition-none",
          picked ? "bg-(--accent-soft)" : "hover:bg-default/50",
        )}
      >
        <span className="relative w-full">
          <GameIcon
            icon={icon}
            label={name}
            placeholder={placeholder}
            className={cn("aspect-square w-full rounded-[12px] text-[22px]", iconTone(rarity))}
          />
          {badge}
          {picked !== undefined && (
            <TickBox checked={picked} className="absolute! top-1 left-1 bg-(--overlay)" />
          )}
        </span>
        <span className="w-full truncate text-center text-[13px] leading-tight">{name}</span>
        <span className="h-4 w-full truncate text-center text-[11px] text-muted leading-4">
          {note}
        </span>
        {talents !== undefined && (
          <span className="h-4 w-full truncate text-center text-[11px] text-muted leading-4 tabular">
            {talents}
          </span>
        )}
      </button>
      {tip.bubble}
    </li>
  )
}

/** Who wields an owned weapon, on the weapon's icon. */
export function Wielder({ wielder, className }: { wielder: string; className?: string }) {
  const data = characterData(wielder)
  const name = wielder === "Traveler" ? lookup("characters", "Traveler").name : data.name
  return (
    <span aria-hidden className="absolute right-0.5 bottom-0.5">
      <GameIcon
        icon={data.icon}
        label={name}
        className={cn(
          "size-6 rounded-full border border-border bg-surface-secondary text-[10px]",
          className,
        )}
      />
    </span>
  )
}
