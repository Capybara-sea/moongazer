// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Segmented } from "@/components/Segmented"
import { type WishRecord, wishInventory } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { itemView } from "./items"

const t = text.wishes.summary
type Kind = "characters" | "weapons"
type Entry = ReturnType<typeof wishInventory>[number]

/**
 * Every character and weapon the records hold and how many times each came,
 * by rarity, most first. Modified from PR #15's ArchiveInventory (Masterain98).
 */
export function SummaryView({ records }: { records: readonly WishRecord[] }) {
  const [kind, setKind] = useState<Kind>("characters")
  const lists = useMemo(
    () => ({
      characters: wishInventory(records, "characters"),
      weapons: wishInventory(records, "weapons"),
    }),
    [records],
  )
  const groups = useMemo(() => {
    const byRank = new Map<number, Entry[]>()
    for (const entry of lists[kind]) {
      const list = byRank.get(entry.record.rank)
      if (list) list.push(entry)
      else byRank.set(entry.record.rank, [entry])
    }
    return [...byRank]
  }, [lists, kind])
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label={t.kindLabel}
        value={kind}
        options={(["characters", "weapons"] as const).map(value => ({
          value,
          label: t.kinds[value](lists[value].length),
        }))}
        onPick={setKind}
        className="self-start"
      />
      {groups.length ? (
        groups.map(([rank, entries]) => (
          <section key={rank} className="flex flex-col gap-2">
            <h2 className="flex items-baseline gap-2 font-semibold text-[15px]">
              {rank ? text.wishes.full.star(rank) : text.wishes.archive.unknown}
              <span className="font-normal text-[12px] text-muted tabular">
                {t.group(
                  kind,
                  entries.length,
                  entries.reduce((sum, entry) => sum + entry.count, 0),
                )}
              </span>
            </h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-x-2 gap-y-3">
              {entries.map(entry => (
                <Item key={entry.record.itemId} entry={entry} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="py-3 text-[13px] text-muted">{t.empty}</p>
      )}
    </div>
  )
}

function Item({ entry: { record, count } }: { entry: Entry }) {
  const { name, icon } = itemView(record.itemId, record.name)
  return (
    <li className="flex min-w-0 flex-col items-center gap-1">
      <span className="relative w-full">
        <GameIcon
          icon={icon}
          label={name}
          className={cn("aspect-square w-full rounded-[10px] text-[13px]", iconTone(record.rank))}
        />
        {/* The count on the icon's corner, as the game marks a stack. */}
        <b className="absolute right-0 bottom-0 min-w-6 rounded-tl-[8px] rounded-br-[10px] bg-[rgb(0_0_0/0.62)] px-1.5 text-center font-semibold text-[13px] text-white leading-5 tabular">
          {formatNumber(count)}
        </b>
      </span>
      <span className="w-full truncate text-center text-[11px] text-muted">{name}</span>
    </li>
  )
}
