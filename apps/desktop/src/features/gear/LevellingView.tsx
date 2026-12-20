// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useState } from "react"
import { ArtifactScore } from "@/components/ArtifactScore"
import { ArtifactSubstats } from "@/components/ArtifactSubstats"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine, EmptyState } from "@/components/EmptyState"
import { GlyphIcon } from "@/components/GlyphIcon"
import { LinkButton } from "@/components/LinkButton"
import { GLIDES, Panel } from "@/components/Panel"
import { ScoreBullet } from "@/components/ScoreBullet"
import { Tag } from "@/components/Tag"
import type { Account } from "@/domain/account"
import { chanceAbove, pieceValue } from "@/domain/artifactValue"
import { statShort } from "@/domain/builds"
import type { GearData } from "@/domain/gear"
import { SLOT_ICONS, SLOTS, type SlotKey } from "@/domain/good"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useListGlide } from "@/lib/useListGlide"
import { useGearViewStore } from "@/stores/gearViewStore"
import { Face, PieceIcon } from "./Face"
import { WearerName } from "./ValueCard"
import { chanceText, type Fit, type RankedRow, rankedRows, tableOf, type ValuedRow } from "./values"
import { WearerPicker } from "./WearerPicker"

const t = text.gear.levelling
/** Pieces listed for a slot once opened. */
const LISTED = 5
/** Pieces shown before the slot is opened: one line of the widest grid. */
const FIRST = 3
/** Characters named under a piece. */
const NAMED = 2

type Props = { account: Account; gear: GearData }

/**
 * For each slot, the artifacts below max level expected to score the highest once levelled:
 * for the characters each is worth the most to, the range it can end in as a bar against the
 * piece that character wears, and the chance it ends above it.
 */
export function LevellingView({ account, gear }: Props) {
  const valuedFor = useGearViewStore(s => s.valuedFor)
  const table = useMemo(() => tableOf(account, gear), [account, gear])
  const bySlot = useMemo(
    () =>
      SLOTS.map(slot => ({
        slot,
        list: rankedRows(table, {
          slot,
          set: null,
          equip: "all",
          main: null,
          levels: "unlevelled",
          valuedFor,
        }).slice(0, LISTED),
      })),
    [table, valuedFor],
  )
  if (table.wearers.length === 0) return <EmptyState>{text.gear.noWearers}</EmptyState>
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-[1_1_320px] text-[12px] text-muted">{t.line}</p>
        <WearerPicker wearers={table.wearers} />
      </div>
      <div className="flex flex-col gap-4">
        {bySlot.map(({ slot, list }) => (
          <SlotPanel key={slot} slot={slot} list={list} />
        ))}
      </div>
    </>
  )
}

/** A slot's pieces side by side: three fit a line from a 1280 px window, fewer when narrower. */
function SlotPanel({ slot, list }: { slot: SlotKey; list: readonly RankedRow[] }) {
  const [open, setOpen] = useState(false)
  const shown = open ? list : list.slice(0, FIRST)
  const panel = useListGlide<HTMLElement>(shown.map(ranked => ranked.row.id).join())
  return (
    <Panel ref={panel} aria-label={text.game.slots[slot]} className={cn(GLIDES, "gap-1")}>
      <CardHeader
        title={text.game.slots[slot]}
        lead={<GlyphIcon icon={SLOT_ICONS[slot]} className="order-first size-5" />}
      >
        {list.length > FIRST && (
          <LinkButton label={open ? t.less : t.more} arrow={false} onPress={() => setOpen(!open)} />
        )}
      </CardHeader>
      {list.length === 0 ? (
        <EmptyLine>{t.none}</EmptyLine>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(max(300px,calc((100%-3rem)/3)),1fr))] gap-x-6 gap-y-4 pt-1">
          {shown.map(ranked => (
            <li key={ranked.row.id} data-glide className="flex min-w-0 flex-col gap-2">
              <Candidate ranked={ranked} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** One piece of a slot's list. */
function Candidate({ ranked: { row, value, best } }: { ranked: RankedRow }) {
  const { artifact, setName } = row
  const { mainStatKey, level } = artifact
  return (
    <>
      <div className="flex items-center gap-3">
        <PieceIcon artifact={artifact} className="size-10 rounded-[8px]" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold text-[13px] leading-[1.4]">{setName}</span>
          <span className="truncate text-[12px] text-muted">
            {statShort(mainStatKey)} · {text.artifacts.level(level)}
          </span>
        </div>
        <span className="flex flex-none flex-col items-end">
          <ArtifactScore score={value} className="text-[16px]" />
          <span className="text-[11px] text-muted">{text.gear.expected}</span>
        </span>
      </div>
      <ArtifactSubstats artifact={artifact} short />
      <div className="flex flex-col gap-2 text-[12px]">
        {best.slice(0, NAMED).map(fit => (
          <FitLine key={fit.wearer.character.key} fit={fit} row={row} />
        ))}
      </div>
    </>
  )
}

function FitLine({ fit: { wearer, score }, row: { artifact } }: { fit: Fit; row: ValuedRow }) {
  const wearing = artifact.location === wearer.wielder
  const worn = wearing ? undefined : wearer.worn[artifact.slotKey]
  const range = useMemo(() => pieceValue(wearer.scorer, artifact), [wearer, artifact])
  const chance = useMemo(
    () => (worn === undefined ? undefined : chanceAbove(wearer.scorer, artifact, worn)),
    [wearer, artifact, worn],
  )
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <Face characterKey={wearer.character.key} className="size-5 text-[10px]" />
        <WearerName wearer={wearer} setKey={artifact.setKey} />
        <span className="tabular flex-none text-muted">
          {text.gear.value.range(range.low.toFixed(1), range.high.toFixed(1))}
        </span>
        <span className="flex min-w-[7em] flex-none justify-end">
          {wearing ? (
            <Tag>{text.gear.wearing}</Tag>
          ) : chance === undefined ? (
            <span className="text-muted">{text.gear.value.emptySlot}</span>
          ) : (
            <span className={cn("tabular", chance >= 0.5 ? "text-(--ok)" : "text-muted")}>
              {text.gear.value.beats(chanceText(chance))}
            </span>
          )}
        </span>
      </span>
      <ScoreBullet score={score} mark={worn} range={range} className="ml-7 h-1.5" />
    </div>
  )
}
