// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Check, Copy, ExternalLink } from "lucide-react"
import { type PointerEvent, useEffect, useMemo, useState } from "react"
import { Bar } from "@/components/Bar"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Panel } from "@/components/Panel"
import { ShownCount } from "@/components/ShownCount"
import { Tag } from "@/components/Tag"
import {
  ARCANA,
  ARCANA_BACK,
  ARCANA_TIERS,
  type ArcanaFilter,
  type ArcanaView,
  type ArcanumRow,
  arcanaView,
  boxCode,
  listedArcana,
  roman,
  tierFills,
} from "@/domain/arcana"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { iconUrl } from "@/lib/iconUrl"
import { useCurrentAccount } from "@/stores/accountStore"
import { useArcanaListStore } from "@/stores/arcanaListStore"
import { CardDialog, SiteDialog } from "./ArcanaDialogs"
import { AccountNotices, BackLink, HeadStat, PageHead } from "./parts"

const t = text.arcanaPage
const FILTERS: ArcanaFilter[] = ["all", "held", "missing", "duplicate"]
const COPIED_MS = 1500

/** The Lunar Arcana held, with the Box code the exchange site imports. */
export function ArcanaPage() {
  const { snapshot, account } = useCurrentAccount()
  const view = useMemo(() => (account ? arcanaView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead title={t.title}>{view && <Stats view={view} />}</PageHead>
      <AccountNotices />
      {account && !view && (
        <EmptyState action={<p className="text-[12px]">{t.notReadDetail}</p>}>
          {t.notRead}
        </EmptyState>
      )}
      {view && <Cards view={view} uid={snapshot?.uid ?? null} />}
    </div>
  )
}

/** The kinds, the copies, the spare ones and the achievement's tiers, a bar each tier. */
function Stats({ view }: { view: ArcanaView }) {
  const total = ARCANA.length
  const fills = tierFills(view.kinds)
  const reached = ARCANA_TIERS.filter(tier => view.kinds >= tier).length
  const next = ARCANA_TIERS[reached]
  return (
    <>
      <HeadStat
        label={t.kinds}
        value={view.kinds}
        unit={t.kindsOf(total)}
        bar={total > 0 ? view.kinds / total : 0}
      />
      <HeadStat label={t.copies} value={view.copies} unit={t.copiesUnit} />
      <HeadStat
        label={t.spare}
        value={view.copies - view.kinds}
        unit={t.copiesUnit}
        tip={t.spareLine}
      />
      <HeadStat
        label={t.achievement}
        value={reached}
        unit={t.tiersOf(ARCANA_TIERS.length)}
        tip={[
          next === undefined ? t.tiersDone : t.tierLeft(next - view.kinds),
          ARCANA_TIERS.map(t.tier).join(" · "),
        ].join("\n")}
      >
        <span aria-hidden className="mt-1 grid grid-cols-3 gap-1">
          {ARCANA_TIERS.map((tier, i) => {
            const fill = fills[i] ?? 0
            return (
              <Bar key={tier} value={fill} tone={fill >= 1 ? "ok" : "accent"} className="h-1" />
            )
          })}
        </span>
      </HeadStat>
    </>
  )
}

function Cards({ view, uid }: { view: ArcanaView; uid: number | null }) {
  const filter = useArcanaListStore(s => s.filter)
  const { setFilter, reset } = useArcanaListStore.getState()
  const [picked, setPicked] = useState<ArcanumRow | null>(null)
  const [site, setSite] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  const none = view.kinds === 0
  const copy = async () => {
    if (none) return false
    try {
      await navigator.clipboard.writeText(boxCode(view.rows.map(row => row.count)))
      setCopied(true)
      return true
    } catch {
      // Nothing to undo: the button can be pressed again.
      return false
    }
  }
  const rows = listedArcana(view, filter)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.filterLabel} className="flex flex-wrap gap-1.5">
          {FILTERS.map(value => (
            <FilterChip key={value} pressed={filter === value} onPress={() => setFilter(value)}>
              {t.filters[value]}
            </FilterChip>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" isDisabled={none} onPress={() => void copy()}>
            <span className="mg-swap size-[15px]">
              <Copy aria-hidden className={cn("size-full", !copied && "is-shown")} />
              <Check aria-hidden className={cn("size-full text-(--ok)", copied && "is-shown")} />
            </span>
            {t.copyBox}
          </Button>
          <Button variant="outline" onPress={() => setSite(true)}>
            <ExternalLink aria-hidden className="size-[15px]" />
            {t.openSite}
          </Button>
          <span aria-live="polite" className="sr-only">
            {copied ? t.boxCopied : ""}
          </span>
          <ShownCount shown={rows.length} total={view.rows.length} format={t.shown} />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState action={<ClearFilters onPress={reset} />}>{t.noMatch}</EmptyState>
      ) : (
        <Panel aria-label={t.list} className="p-3">
          <div className="arcana-grid flex flex-wrap justify-center gap-x-5 gap-y-4">
            {rows.map(row => (
              <Card key={row.info.id} row={row} onOpen={() => setPicked(row)} />
            ))}
          </div>
        </Panel>
      )}
      <CardDialog row={picked} onClose={() => setPicked(null)} />
      <SiteDialog open={site} view={view} uid={uid} onClose={() => setSite(false)} />
    </>
  )
}

/** Tilts the full art toward the pointer: up to 10° across, 8° down the face. */
function tilt(e: PointerEvent<HTMLSpanElement>) {
  const art = e.currentTarget.firstElementChild as HTMLElement | null
  if (!art) return
  const r = e.currentTarget.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width - 0.5
  const y = (e.clientY - r.top) / r.height - 0.5
  art.style.setProperty("--arcana-ry", `${(x * 20).toFixed(2)}deg`)
  art.style.setProperty("--arcana-rx", `${(-y * 16).toFixed(2)}deg`)
}

function untilt(e: PointerEvent<HTMLSpanElement>) {
  const art = e.currentTarget.firstElementChild as HTMLElement | null
  art?.style.removeProperty("--arcana-ry")
  art?.style.removeProperty("--arcana-rx")
}

/** A card's compact face, or its back when not held; hovering a held one shows its full art. */
function Card({ row, onOpen }: { row: ArcanumRow; onOpen: () => void }) {
  const { info, count } = row
  const held = count > 0
  return (
    <button
      type="button"
      aria-label={t.cardLabel(info.full, count)}
      onClick={onOpen}
      className="arcana-card flex w-[152px] cursor-pointer flex-col items-center gap-2 rounded-[12px] px-1 pt-2 pb-2.5 focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2"
    >
      <span
        className="arcana-face"
        data-held={held || undefined}
        onPointerMove={held ? tilt : undefined}
        onPointerLeave={held ? untilt : undefined}
      >
        {held && <img className="arcana-art" src={iconUrl(info.art)} alt="" draggable={false} />}
        <img
          className="arcana-compact"
          src={iconUrl(held ? info.icon : ARCANA_BACK)}
          alt=""
          draggable={false}
        />
      </span>
      <span className="flex min-h-[18px] items-center gap-1.5 whitespace-nowrap text-[13px]">
        <span className="text-muted tabular">{roman(info.id)}</span>
        <span className={cn(!held && "text-muted")}>{info.name}</span>
        {held && (
          <Tag tone={count > 1 ? "accent" : "default"} className="tabular">
            {t.count(count)}
          </Tag>
        )}
      </span>
    </button>
  )
}
