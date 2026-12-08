// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronDown } from "lucide-react"
import { useId, useMemo, useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { Segmented } from "@/components/Segmented"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { HARD_PITY, luckOf, type PoolSummary, type Pull } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatDateTime, formatNumber, formatTimeWithSeconds } from "@/lib/format"
import { ArchiveViewPicker } from "./ArchiveViewPicker"
import {
  ARCHIVE_LAYOUTS,
  type ArchiveLayout,
  ongoingInterval,
  presentPool,
  presentRadiance,
  readLayout,
  saveLayout,
} from "./archivePresentation"
import { itemView, LUCK_TONES, TAG_TONES } from "./items"
import { RadianceBadge } from "./RadianceBadge"
import { WishBars, wishBarItem } from "./WishBars"
import { WishSequence } from "./WishSequence"

const t = text.wishes
const a = t.archive

type Props = {
  pool: PoolSummary
  pulls: readonly Pull[]
  fate: { points: number; at?: number }
  onOpen: () => void
}

/** The web archive's card layout, driven by the same local summary as the wish forecast. */
export function PoolRow({ pool, pulls, fate, onOpen }: Props) {
  const [layout, setLayout] = useState<ArchiveLayout>(() => readLayout(pool.key))
  const [measure, setMeasure] = useState<"statistics" | "proportion">("statistics")
  const [expanded, setExpanded] = useState(true)
  const [rank, setRank] = useState<"5" | "4">("5")
  const group = useId()
  const summary = useMemo(() => presentPool(pulls), [pulls])
  const radiance = useMemo(
    () => (pool.key === "character" ? presentRadiance(pool) : undefined),
    [pool],
  )
  const name = t.pools[pool.key]
  const of = HARD_PITY[pool.key]
  const novice = pool.key === "novice"
  const itemRank = rank === "5" ? 5 : 4
  const items = itemRank === 5 ? pool.fives : pool.fours
  const ranks = [
    [5, pool.fives.length],
    [4, pool.fours.length],
    [3, summary.threes],
    ...(summary.unknown ? [[0, summary.unknown]] : []),
  ]
  const selectLayout = (value: ArchiveLayout) => {
    setLayout(value)
    saveLayout(pool.key, value)
  }
  return (
    <section className="glass wish-archive-card" aria-label={name}>
      <header className="wish-archive-header">
        <h2>{name}</h2>
        <ArchiveViewPicker layouts={ARCHIVE_LAYOUTS} selected={layout} onSelect={selectLayout}>
          <button
            type="button"
            aria-label={expanded ? a.collapse : a.expand}
            aria-controls={group}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronDown aria-hidden size={16} className={expanded ? "rotate-180" : ""} />
          </button>
        </ArchiveViewPicker>
      </header>
      <div className="wish-archive-summary">
        <div className="wish-total">
          <div className="wish-total-count">
            <strong>
              <RollingNumber value={pool.total} />
            </strong>
            <span>{t.row.pulls}</span>
          </div>
          {radiance && <RadianceBadge value={radiance} />}
          {pool.key === "weapon" && (
            <div className="wish-pool-tags">
              <Tip content={pool.guaranteed ? t.row.guaranteedWeaponTip : t.row.smallWeaponTip}>
                <Tag small tone="accent">
                  {pool.guaranteed ? t.row.guaranteed : t.row.small}
                </Tag>
              </Tip>
              <Tip
                content={
                  fate.at === undefined ? t.row.fateGuess : t.row.fateRead(formatDateTime(fate.at))
                }
              >
                <Tag small outline>
                  {t.row.fate(fate.points)}
                </Tag>
              </Tip>
            </div>
          )}
          {novice && pool.total >= of && (
            <Tag small outline>
              {t.row.noviceDone}
            </Tag>
          )}
          {pool.key === "chronicled" && pool.total > 0 && !pool.fives.length && (
            <Tag small outline>
              {t.row.noFive}
            </Tag>
          )}
        </div>
        <PityBar
          label={novice ? t.row.made : a.pity5}
          count={pool.pity}
          max={of}
          gold
          empty={!pool.total}
        />
        <PityBar label={a.pity4} count={pool.pity4} max={10} empty={!pool.total} />
        <div className="wish-card-footer">
          <span>
            {pool.first !== undefined && pool.last !== undefined
              ? t.row.range(formatDate(pool.first), formatDate(pool.last))
              : t.row.empty}
          </span>
          <button type="button" onClick={onOpen}>
            {t.row.all}
          </button>
        </div>
      </div>
      <div id={group} hidden={!expanded}>
        {expanded && (
          <>
            <div className="wish-card-measure">
              <Segmented
                label={a.measure}
                value={measure}
                onPick={setMeasure}
                options={
                  [
                    { value: "statistics", label: a.statistics },
                    { value: "proportion", label: a.proportion },
                  ] as const
                }
              />
            </div>
            {measure === "statistics" ? (
              <dl className="wish-card-metrics">
                <Metric label={a.fiveAverage} value={pool.average?.toFixed(2)} />
                {(pool.key === "character" || pool.key === "weapon") && (
                  <Metric label={a.upAverage} value={pool.averageUp?.toFixed(2)} />
                )}
                <div className="wish-extremes">
                  <div>
                    <dt>{a.best}</dt>
                    <dd>{summary.min ?? text.number.missing}</dd>
                  </div>
                  <div>
                    <dt>{a.worst}</dt>
                    <dd>{summary.max ?? text.number.missing}</dd>
                  </div>
                </div>
              </dl>
            ) : (
              <dl className="wish-card-metrics">
                {ranks.map(([r = 0, count = 0]) => (
                  <Metric
                    key={r}
                    label={r ? t.full.star(r) : a.unknown}
                    value={formatNumber(count)}
                    sub={pool.total ? t.row.rate(count / pool.total) : text.number.missing}
                  />
                ))}
              </dl>
            )}
            {layout === "sequence" ? (
              <WishSequence data={summary} pulls={pulls} />
            ) : (
              <div className="wish-grid-wrap">
                <Segmented
                  label={t.row.rarityLabel(name)}
                  value={rank}
                  onPick={setRank}
                  options={[
                    { value: "5", label: t.row.five },
                    { value: "4", label: t.row.four },
                  ]}
                />
                {layout === "bars" ? (
                  <WishBars
                    key={rank}
                    rank={itemRank}
                    rows={items}
                    current={ongoingInterval(pulls, itemRank)}
                    total={pool.total}
                    nominal={itemRank === 5 ? of : 10}
                    itemOf={wishBarItem}
                  />
                ) : items.length ? (
                  <ul className="wish-pull-grid" aria-label={t.row.strip(name)}>
                    {items.map(pull => (
                      <PullItem
                        key={pull.id}
                        pull={pull}
                        of={itemRank === 5 ? of : 10}
                        rank={itemRank}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="wish-archive-empty">{itemRank === 5 ? t.row.none5 : t.row.none4}</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function Metric({ label, value, sub }: { label: string; value?: string; sub?: string }) {
  return (
    <div className="wish-metric">
      <dt>{label}</dt>
      <dd>{value ?? text.number.missing}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  )
}

function PityBar({
  label,
  count,
  max,
  gold = false,
  empty,
}: {
  label: string
  count: number
  max: number
  gold?: boolean
  empty: boolean
}) {
  return (
    <div className="wish-pity-line" data-gold={gold || undefined}>
      <i aria-hidden style={{ width: `${empty ? 0 : Math.min(1, count / max) * 100}%` }} />
      <span>{label}</span>
      <b>{empty ? text.number.missing : count}</b>
    </div>
  )
}

/** A pull's hover text: the item, and when it was pulled to the second. */
export function PullTip({ name, time }: { name: string; time: number }) {
  return (
    <span className="flex flex-col">
      <span>{name}</span>
      <span className="text-muted tabular">
        {formatDate(time)} {formatTimeWithSeconds(time)}
      </span>
    </span>
  )
}

function PullItem({ pull, of, rank }: { pull: Pull; of: number; rank: 4 | 5 }) {
  const { name, icon } = itemView(pull.itemId, pull.name)
  const tag = pull.tag
  return (
    <Tip
      as="li"
      tabIndex={0}
      content={<PullTip name={name} time={pull.time} />}
      className="wish-grid-item"
    >
      <GameIcon
        icon={icon}
        label={name}
        className={cn("aspect-square w-full rounded-[8px] text-[13px]", iconTone(rank))}
      />
      <span className="wish-grid-name" title={name}>
        {name}
      </span>
      <span
        className={cn(
          "min-w-8 rounded-[6px] px-1.5 text-center font-semibold text-[13px] leading-5 tabular",
          rank === 5 ? LUCK_TONES[luckOf(pull.pity, of)] : "bg-(--purple-bg)",
        )}
      >
        {pull.pity}
      </span>
      {tag ? (
        <Tag small {...TAG_TONES[tag]}>
          {t.tags[tag]}
        </Tag>
      ) : (
        <span className="h-[15px]" />
      )}
    </Tip>
  )
}
