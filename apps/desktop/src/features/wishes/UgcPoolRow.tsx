// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { tagClass } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { UGC_PITY, type UgcPull, type UgcSummary, ugcItem } from "@/domain/ugcWishes"
import { luckOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatNumber } from "@/lib/format"
import { ArchiveViewPicker } from "./ArchiveViewPicker"
import { ODE_LAYOUTS, type OdeLayout, readLayout, saveLayout } from "./archivePresentation"
import { LUCK_TONES } from "./items"
import { PullTip } from "./PoolRow"
import { odeBarItem, WishBars } from "./WishBars"

const t = text.wishes

const RANKS = [
  [5, "bg-(--gold-fg)", "text-(--gold-fg)"],
  [4, "bg-(--purple-fg)", "text-(--purple-fg)"],
  [3, "bg-muted", "text-muted"],
] as const

/**
 * One of Miliastra Wonderland's two pools, laid out as the game's pools are:
 * its pity on the left (worked out, not official), the count of each rank,
 * and its top-rank items, newest first.
 */
export function UgcPoolRow({ pool }: { pool: UgcSummary }) {
  const preference = `ode:${pool.key}`
  const [layout, setLayout] = useState(() => readLayout(preference, ODE_LAYOUTS))
  const selectLayout = (value: OdeLayout) => {
    setLayout(value)
    saveLayout(preference, value)
  }
  const name = t.ugcPools[pool.key]
  const range =
    pool.first !== undefined && pool.last !== undefined
      ? t.row.range(formatDate(pool.first), formatDate(pool.last))
      : t.row.empty
  return (
    <section
      aria-label={name}
      className={cn(
        "glass grid grid-cols-[256px_minmax(0,1fr)] items-start overflow-hidden rounded-[14px] border border-border bg-surface max-[720px]:grid-cols-1",
        layout === "strip" && "min-h-[152px] max-[720px]:min-h-0",
      )}
    >
      <div className="flex flex-col gap-1.5 self-stretch border-(--separator) border-r px-4 py-3">
        <div className="wish-ode-heading flex flex-wrap items-center gap-1.5">
          <b className="font-semibold text-[15px]">{name}</b>
          <ArchiveViewPicker layouts={ODE_LAYOUTS} selected={layout} onSelect={selectLayout} />
          <span className="ml-auto font-semibold text-[18px] tabular">
            {formatNumber(pool.total)}
            <span className="font-normal text-[12px] text-muted"> {t.row.pulls}</span>
          </span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[12px] text-muted">{t.row.pity}</span>
          <span className="font-semibold text-[28px] leading-[1.05] tabular">
            <RollingNumber value={pool.pity} />
          </span>
          <span className="text-[12px] text-muted tabular">/ {UGC_PITY}</span>
        </div>
        <span aria-hidden className="block h-1 rounded-full bg-(--separator)">
          <span
            className="block h-1 rounded-full bg-(--gold-fg)"
            style={{ width: `${Math.min(100, (pool.pity / UGC_PITY) * 100)}%` }}
          />
        </span>
        <div className="flex min-h-[18px] flex-wrap gap-1">
          <Tip content={t.ugc.pityTip(pool.top)} className={tagClass({ outline: true })}>
            {t.ugc.pityGuess}
          </Tip>
        </div>
        <span
          className={cn(
            "min-w-0 truncate text-[11px] text-muted tabular",
            layout === "strip" && "mt-auto",
          )}
        >
          {range}
        </span>
      </div>
      <div
        className={cn(
          "flex min-w-0 gap-3 self-stretch px-3 py-3",
          layout === "strip" ? "items-center" : "flex-wrap items-start",
        )}
      >
        <ul
          aria-label={t.row.rarityLabel(name)}
          className="flex w-[164px] flex-none flex-col gap-1 tabular"
        >
          {RANKS.filter(([rank]) => rank <= pool.top).map(([rank, dot, tone]) => (
            <li key={rank} className="flex h-8 items-center gap-2 px-2.5 text-[12px]">
              <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
              <span className={tone}>{t.ugc.rank(rank)}</span>
              <b className="ml-auto font-semibold text-[14px]">{pool.counts[rank] ?? 0}</b>
              <span className="w-[54px] text-right text-[11px] text-muted">
                {pool.total > 0 ? t.row.rate((pool.counts[rank] ?? 0) / pool.total) : ""}
              </span>
            </li>
          ))}
        </ul>
        {layout === "bars" ? (
          <div className="min-w-[min(100%,220px)] flex-1">
            <WishBars
              rank={pool.top}
              rows={pool.tops}
              current={pool.pity}
              total={pool.total}
              nominal={UGC_PITY}
              itemOf={odeBarItem}
            />
          </div>
        ) : (
          <>
            <span aria-hidden className="w-px flex-none self-stretch bg-(--separator)" />
            <ol
              aria-label={t.row.strip(name)}
              className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto overflow-y-hidden pb-0.5 [scrollbar-width:thin]"
            >
              <Tip
                as="li"
                content={t.row.currentTip(pool.pity)}
                className="flex w-[50px] flex-none flex-col items-center gap-1"
              >
                <span
                  aria-hidden
                  className="flex size-[46px] items-center justify-center rounded-[12px] border-[1.5px] border-border border-dashed text-muted"
                >
                  ?
                </span>
                <span className="min-w-8 rounded-[6px] px-1.5 text-center font-semibold text-(--gold-fg) text-[13px] leading-5 shadow-[inset_0_0_0_1px_var(--gold-fg)] tabular">
                  {pool.pity}
                </span>
                <span className="h-[15px] text-[10px] text-muted leading-[15px]">
                  {t.row.current}
                </span>
              </Tip>
              {pool.tops.map(pull => (
                <Pull key={pull.id} pull={pull} />
              ))}
              {pool.tops.length === 0 && (
                <li className="self-center px-3 text-[12px] text-muted">
                  {pool.top === 5 ? t.row.none5 : t.row.none4}
                </li>
              )}
            </ol>
          </>
        )}
      </div>
    </section>
  )
}

function Pull({ pull }: { pull: UgcPull }) {
  const item = ugcItem(pull.itemId)
  const name = item?.name ?? pull.name
  return (
    <Tip
      as="li"
      content={<PullTip name={name} time={pull.time} />}
      className="flex w-[50px] flex-none flex-col items-center gap-1"
    >
      <GameIcon
        icon={item?.icon}
        label={name}
        className={cn("size-[46px] rounded-[12px] text-[13px]", iconTone(pull.rank))}
      />
      <span
        className={cn(
          "min-w-8 rounded-[6px] px-1.5 text-center font-semibold text-[13px] leading-5 tabular",
          LUCK_TONES[luckOf(pull.pity, UGC_PITY)],
        )}
      >
        {pull.pity}
      </span>
      <span className="h-[15px]" />
    </Tip>
  )
}
