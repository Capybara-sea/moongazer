// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type KeyboardEvent, useMemo, useRef } from "react"
import { flushSync } from "react-dom"
import { ElementIcon } from "@/components/ElementIcon"
import { EmptyState } from "@/components/EmptyState"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { type GearData, TIER_COUNT } from "@/domain/gear"
import { gearable } from "@/domain/gearTeam"
import { COLUMNS, columnOf, dropInTier, placeInTier, stepInTier, tierOf } from "@/domain/gearTiers"
import { characterData } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useGearStore } from "@/stores/gearStore"
import { Face } from "./Face"
import { TIER_TONES } from "./tiers"
import { type BoardDrop, POOL, useBoardDrag } from "./useBoardDrag"

const t = text.gear.priority
/** Two faces fit a column side by side in the narrowest window. */
const FACE = "size-9 rounded-[8px] text-[13px] min-[1180px]:size-10 min-[1180px]:text-[14px]"
const CELL = "flex min-h-[58px] flex-wrap content-start gap-1 border-(--separator) border-l p-1.5"

type Props = { account: Account; gear: GearData }

/**
 * The board characters are ranked on: a row for each tier, the first picking its artifacts
 * first, and a column for each element. The characters in no tier wait in the last row; a face
 * is dragged from one row to another, or moved with the arrow keys.
 */
export function PriorityView({ account, gear }: Props) {
  const board = useRef<HTMLDivElement>(null)
  const { weights } = gear
  const people = useMemo(() => gearable(account, { weights }), [account, weights])
  const wears = new Map(people.map(each => [each.character.key, each.worn.length > 0]))
  const tiers = Array.from({ length: TIER_COUNT }, (_, tier) =>
    (gear.tiers[tier] ?? []).filter(key => wears.has(key)),
  )
  const ranked = new Set(tiers.flat())
  const pool = people
    .map(each => each.character)
    .filter(character => !ranked.has(character.key))
    .sort(
      (a, b) =>
        (characterData(b.key).rarity ?? 0) - (characterData(a.key).rarity ?? 0) ||
        b.level - a.level,
    )
    .map(character => character.key)
  const columns = COLUMNS.filter(
    column => column !== null || people.some(each => columnOf(each.character.key) === null),
  )
  const save = (next: string[][]) =>
    useGearStore.getState().change(data => ({ ...data, tiers: next }))
  const drop = ({ key, tier, over }: BoardDrop) => {
    const from = tierOf(gear.tiers, key)
    if (over === key || (tier === null && from < 0)) return
    save(
      tier === null ? placeInTier(gear.tiers, key, null) : dropInTier(gear.tiers, key, tier, over),
    )
  }
  const drag = useBoardDrag(drop)
  const heldColumn = drag.held === null ? undefined : columnOf(drag.held)

  const onKey = (e: KeyboardEvent<HTMLElement>, key: string) => {
    const from = tierOf(gear.tiers, key)
    let next: string[][]
    if (e.key === "ArrowUp" && from !== 0) {
      next = placeInTier(gear.tiers, key, from < 0 ? TIER_COUNT - 1 : from - 1)
    } else if (e.key === "ArrowDown" && from >= 0) {
      next = placeInTier(gear.tiers, key, from === TIER_COUNT - 1 ? null : from + 1)
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && from >= 0) {
      next = stepInTier(gear.tiers, key, e.key === "ArrowLeft" ? -1 : 1, each => wears.has(each))
    } else {
      return
    }
    e.preventDefault()
    flushSync(() => save(next))
    // The face is drawn anew in another cell, which took the focus away.
    board.current?.querySelector<HTMLElement>(`[data-face="${CSS.escape(key)}"]`)?.focus()
  }

  if (people.length === 0) return <EmptyState>{text.gear.noWearers}</EmptyState>
  const rows = [...tiers.map((keys, tier) => ({ tier, keys })), { tier: null, keys: pool }]
  return (
    <>
      <p className="text-[12px] text-muted">{t.line}</p>
      <div
        ref={board}
        className="glass grid overflow-hidden rounded-[16px] border border-border bg-surface"
        style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(0, 1fr))` }}
      >
        <span />
        {columns.map(column => (
          <div
            key={column ?? "other"}
            className="flex items-center justify-center gap-1.5 border-(--separator) border-l px-1 py-2 text-[13px]"
          >
            {column && <ElementIcon element={column} className="size-4 flex-none" />}
            <span
              className="truncate font-semibold"
              style={column ? { color: `var(--el-${column})` } : undefined}
            >
              {column ? text.game.elements[column] : t.other}
            </span>
            <span className="tabular text-[12px] text-muted">
              {tiers.flat().filter(key => columnOf(key) === column).length}
            </span>
          </div>
        ))}
        {rows.map(({ tier, keys }) => {
          const row = tier ?? POOL
          const over = drag.held !== null && drag.target === tier
          return (
            <div key={row} className="contents">
              <div
                data-tier={row}
                className={cn(
                  "flex items-center justify-center border-(--separator) border-t px-1 text-center font-semibold",
                  tier === null
                    ? "bg-surface-secondary text-[12px] text-muted"
                    : cn("text-[16px]", TIER_TONES[tier]),
                )}
              >
                {tier === null ? t.pool : t.tier(tier)}
              </div>
              {columns.map(column => (
                <div
                  key={column ?? "other"}
                  data-tier={row}
                  className={cn(
                    CELL,
                    "border-t transition-colors duration-150 motion-reduce:transition-none",
                    over && column === heldColumn && "bg-(--accent-soft)",
                  )}
                >
                  {keys
                    .filter(key => columnOf(key) === column)
                    .map(key => {
                      const { name } = characterData(key)
                      const idle = tier === null && !wears.get(key)
                      return (
                        <Tip
                          key={key}
                          // None while a face is dragged over the others.
                          content={drag.held !== null ? undefined : idle ? t.idleTip(name) : name}
                          className="flex"
                        >
                          <button
                            type="button"
                            {...drag.face(key)}
                            aria-label={t.face(name, tier === null ? t.pool : t.tier(tier))}
                            onKeyDown={e => onKey(e, key)}
                            className={cn(
                              "cursor-grab touch-none rounded-[8px] transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-1 motion-reduce:transition-none",
                              drag.held === key ? "opacity-25" : idle && "opacity-45",
                            )}
                          >
                            <Face characterKey={key} className={FACE} />
                          </button>
                        </Tip>
                      )
                    })}
                </div>
              ))}
            </div>
          )
        })}
      </div>
      {pool.some(key => !wears.get(key)) && <p className="text-[12px] text-muted">{t.idle}</p>}
      {drag.held !== null && (
        <div
          ref={drag.ghost}
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-50 -mt-5 -ml-5"
        >
          <Face characterKey={drag.held} className={cn(FACE, "scale-110 shadow-(--drag-shadow)")} />
        </div>
      )}
    </>
  )
}
