// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { LockKeyhole } from "lucide-react"
import { memo, useMemo, useState } from "react"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { EquipSelect } from "@/components/EquipSelect"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { GlyphIcon } from "@/components/GlyphIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { ShownCount } from "@/components/ShownCount"
import { SortDirection } from "@/components/SortDirection"
import type { Account } from "@/domain/account"
import { statName } from "@/domain/builds"
import type { GearData } from "@/domain/gear"
import { SLOT_ICONS, SLOTS } from "@/domain/good"
import { lookup } from "@/domain/names"
import { lang, text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { WINDOWS } from "@/lib/platform"
import { useBatches } from "@/lib/useBatches"
import { useAccountStore } from "@/stores/accountStore"
import { LEVEL_FILTERS, useGearViewStore } from "@/stores/gearViewStore"
import { LockSuggestions } from "./LockSuggestions"
import { ValueCard } from "./ValueCard"
import { ValuePanel } from "./ValuePanel"
import { mainOptions, rankedRows, setOptions, tableOf, type ValuedRow } from "./values"
import { WearerPicker } from "./WearerPicker"

const t = text.gear.value
/** Cards shown again (the same row after a new snapshot or filter) are not drawn again. */
const Card = memo(ValueCard)

type Props = { account: Account; gear: GearData; uid: number | null }

/**
 * Every artifact by its value to the characters counted: the filters, the cards, and beside
 * them the one picked with its value to every character.
 */
export function ValueView({ account, gear, uid }: Props) {
  const [suggesting, setSuggesting] = useState(false)
  const token = useAccountStore(s => s.shownAccount)
  const chosen = useAccountStore(s => s.shownSelected)
  const slot = useGearViewStore(s => s.slot)
  const pickedSet = useGearViewStore(s => s.set)
  const equip = useGearViewStore(s => s.equip)
  const pickedMain = useGearViewStore(s => s.main)
  const levels = useGearViewStore(s => s.levels)
  const lowFirst = useGearViewStore(s => s.lowFirst)
  const valuedFor = useGearViewStore(s => s.valuedFor)
  const table = useMemo(() => tableOf(account, gear), [account, gear])
  const { rows } = table
  const sets = useMemo(() => setOptions(rows), [rows])
  // A set or main stat picked in another snapshot or slot may be missing here.
  const set = sets.some(option => option.value === pickedSet) ? pickedSet : null
  const mains = useMemo(() => mainOptions(rows, slot), [rows, slot])
  const main = pickedMain !== null && mains.includes(pickedMain) ? pickedMain : null
  const shown = useMemo(
    () => rankedRows(table, { slot, set, equip, main, levels, valuedFor, lowFirst }),
    [table, slot, set, equip, main, levels, valuedFor, lowFirst],
  )
  const { visible, more, sentinel } = useBatches(shown, [
    token,
    chosen,
    slot,
    set,
    equip,
    main,
    levels,
    valuedFor,
    lowFirst,
  ])
  const [picked, setPicked] = useState<number>()
  // The card picked while it is drawn, else the first.
  const opened: ValuedRow | undefined = (
    visible.find(ranked => ranked.row.id === picked) ?? visible[0]
  )?.row
  const { setSlot, setSet, setEquip, setMain, setLevels, setLowFirst, reset } =
    useGearViewStore.getState()
  if (table.wearers.length === 0) return <EmptyState>{text.gear.noWearers}</EmptyState>
  return (
    <>
      <p className="text-[12px] text-muted">{t.line}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.bySlot} className="flex flex-wrap gap-1.5">
          <FilterChip pressed={slot === null} onPress={() => setSlot(null)}>
            {t.all}
          </FilterChip>
          {SLOTS.map(option => (
            <FilterChip key={option} pressed={slot === option} onPress={() => setSlot(option)}>
              <GlyphIcon icon={SLOT_ICONS[option]} className="size-4" />
              {text.game.slotsShort[option]}
            </FilterChip>
          ))}
        </fieldset>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          <LabeledSelect
            label={t.set}
            value={set ?? ""}
            options={[
              { value: "", label: t.allSets, hint: formatNumber(rows.length) },
              ...sets.map(({ value, label, count }) => ({
                value,
                label,
                hint: formatNumber(count),
                icon: (
                  <span aria-hidden className="contents">
                    <GameIcon
                      icon={lookup("artifactSets", value).icon}
                      label={label}
                      className="size-full bg-(--gold-bg) text-(--gold-fg) text-[11px]"
                    />
                  </span>
                ),
              })),
            ]}
            onChange={value => setSet(value || null)}
            className={lang === "en" ? "w-45" : "w-50"}
          />
          <LabeledSelect
            label={t.main}
            value={main ?? ""}
            options={[
              { value: "", label: t.allMains },
              ...mains.map(key => ({ value: key, label: statName(key) })),
            ]}
            onChange={value => setMain(value || null)}
          />
          <LabeledSelect
            label={t.levels}
            value={levels}
            options={LEVEL_FILTERS.map(option => ({
              value: option,
              label: t.levelFilters[option],
            }))}
            onChange={value => {
              const next = LEVEL_FILTERS.find(option => option === value)
              if (next) setLevels(next)
            }}
          />
          <EquipSelect value={equip} onChange={setEquip} />
          <WearerPicker wearers={table.wearers} />
          <SortDirection desc={!lowFirst} onChange={desc => setLowFirst(!desc)} />
          {WINDOWS && uid !== null && (
            <Button variant="outline" onPress={() => setSuggesting(true)}>
              <LockKeyhole aria-hidden className="size-4" />
              {text.ingame.suggest.open}
            </Button>
          )}
          <ShownCount shown={shown.length} total={rows.length} format={t.shown} />
        </div>
      </div>
      {suggesting && uid !== null && (
        <LockSuggestions table={table} uid={uid} onClose={() => setSuggesting(false)} />
      )}
      {shown.length === 0 ? (
        <EmptyState action={<ClearFilters onPress={reset} />}>{t.none}</EmptyState>
      ) : (
        <div className="grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
          <section
            aria-label={t.list}
            className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3"
          >
            {visible.map(ranked => (
              <Card
                key={ranked.row.id}
                ranked={ranked}
                selected={ranked.row === opened}
                onSelect={setPicked}
              />
            ))}
          </section>
          {opened && (
            <aside className="order-first min-[900px]:sticky min-[900px]:top-4 min-[900px]:order-none">
              <ValuePanel table={table} row={opened} />
            </aside>
          )}
        </div>
      )}
      {more && <div ref={sentinel} aria-hidden className="h-px" />}
    </>
  )
}
