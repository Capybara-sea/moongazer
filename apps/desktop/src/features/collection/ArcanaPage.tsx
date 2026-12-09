// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// Hidden until the exchange site can import Box codes again (the author is being asked).
// import { Button } from "@heroui/react"
// import { Check, Copy, ExternalLink } from "lucide-react"
import { type PointerEvent, type ReactNode, useMemo, useState } from "react"
import { Bar } from "@/components/Bar"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { RollingNumber } from "@/components/RollingNumber"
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
  // boxCode,
  listedArcana,
  roman,
  tierFills,
} from "@/domain/arcana"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useArcanaListStore } from "@/stores/arcanaListStore"
import { CardDialog, iconUrl } from "./ArcanaDialogs"
import { AccountNotices, BackLink } from "./parts"

const t = text.arcanaPage
const FILTERS: ArcanaFilter[] = ["all", "held", "missing", "duplicate"]
// const COPIED_MS = 1500

/** The Lunar Arcana held, with the Box code the exchange site imports. */
export function ArcanaPage() {
  const { snapshot, account } = useCurrentAccount()
  const view = useMemo(() => (account ? arcanaView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <div className="flex flex-col gap-0.5">
        <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
        {snapshot && (
          <span className="text-[12px] text-muted tabular">
            {[
              ...(view ? [t.summary(view.kinds, ARCANA.length, view.copies)] : []),
              text.characters.snapshotAt(formatDateTime(snapshot.takenAt)),
            ].join(" · ")}
          </span>
        )}
      </div>
      <AccountNotices />
      {account && !view && <Notice title={t.notRead} detail={t.notReadDetail} />}
      {view && <Stats view={view} />}
      {view && <Cards view={view} />}
    </div>
  )
}

function Stats({ view }: { view: ArcanaView }) {
  const total = ARCANA.length
  const fills = tierFills(view.kinds)
  const reached = ARCANA_TIERS.filter(tier => view.kinds >= tier).length
  const next = ARCANA_TIERS[reached]
  return (
    <Panel
      aria-label={t.stats}
      className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4 p-4"
    >
      <Stat label={t.kinds} value={view.kinds} unit={t.kindsOf(total)}>
        <Bar value={total > 0 ? view.kinds / total : 0} className="h-1.5" />
      </Stat>
      <Stat label={t.copies} value={view.copies} unit={t.copiesUnit} />
      <Stat label={t.spare} value={view.copies - view.kinds} unit={t.copiesUnit}>
        <span className="text-[12px] text-muted">{t.spareLine}</span>
      </Stat>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] text-muted">{t.achievement}</span>
        <span className="font-semibold text-[20px] tabular">
          <RollingNumber value={reached} />{" "}
          <span className="font-normal text-[14px] text-muted">
            {t.tiersOf(ARCANA_TIERS.length)}
          </span>
          <span className="ml-2 font-normal text-[12px] text-muted">
            {next === undefined ? t.tiersDone : t.tierLeft(next - view.kinds)}
          </span>
        </span>
        <span aria-hidden className="grid grid-cols-3 gap-1">
          {ARCANA_TIERS.map((tier, i) => {
            const fill = fills[i] ?? 0
            return (
              <span key={tier} className="flex flex-col gap-1">
                <Bar value={fill} tone={fill >= 1 ? "ok" : "accent"} className="h-1.5" />
                <span
                  className={cn("text-[11px] tabular", fill >= 1 ? "text-(--ok)" : "text-muted")}
                >
                  {t.tier(tier)}
                </span>
              </span>
            )
          })}
        </span>
      </div>
    </Panel>
  )
}

type StatProps = { label: string; value: number; unit: string; children?: ReactNode }

function Stat({ label, value, unit, children }: StatProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="font-semibold text-[20px] tabular">
        <RollingNumber value={value} />{" "}
        <span className="font-normal text-[14px] text-muted">{unit}</span>
      </span>
      {children}
    </div>
  )
}

function Cards({ view }: { view: ArcanaView }) {
  const filter = useArcanaListStore(s => s.filter)
  const { setFilter, reset } = useArcanaListStore.getState()
  const [picked, setPicked] = useState<ArcanumRow | null>(null)
  // Hidden until the exchange site can import Box codes again (the author is being asked).
  // const [site, setSite] = useState(false)
  // const [copied, setCopied] = useState(false)
  // useEffect(() => {
  //   if (!copied) return
  //   const timer = setTimeout(() => setCopied(false), COPIED_MS)
  //   return () => clearTimeout(timer)
  // }, [copied])
  // const none = view.kinds === 0
  // const copy = async () => {
  //   if (none) return false
  //   try {
  //     await navigator.clipboard.writeText(boxCode(view.rows.map(row => row.count)))
  //     setCopied(true)
  //     return true
  //   } catch {
  //     // Nothing to undo: the button can be pressed again.
  //     return false
  //   }
  // }
  // const [siteCopied, setSiteCopied] = useState(false)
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
          {/* Hidden until the exchange site can import Box codes again (the author is being asked).
          <Button variant="outline" isDisabled={none} onPress={() => void copy()}>
            <span className="mg-swap size-[15px]">
              <Copy aria-hidden className={cn("size-full", !copied && "is-shown")} />
              <Check aria-hidden className={cn("size-full text-(--ok)", copied && "is-shown")} />
            </span>
            {t.copyBox}
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void copy().then(done => {
                setSiteCopied(done)
                setSite(true)
              })
            }}
          >
            <ExternalLink aria-hidden className="size-[15px]" />
            {t.openSite}
          </Button>
          <span aria-live="polite" className="sr-only">
            {copied ? t.boxCopied : ""}
          </span> */}
          <ShownCount shown={rows.length} total={view.rows.length} format={t.shown} />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState action={<ClearFilters onPress={reset} />}>{t.noMatch}</EmptyState>
      ) : (
        <Panel aria-label={t.list} className="p-3">
          <div className="arcana-grid grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-5 gap-y-4">
            {rows.map(row => (
              <Card key={row.info.id} row={row} onOpen={() => setPicked(row)} />
            ))}
          </div>
        </Panel>
      )}
      <CardDialog row={picked} onClose={() => setPicked(null)} />
      {/* <SiteDialog open={site} copied={siteCopied ? view : undefined} onClose={() => setSite(false)} /> */}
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
      className="arcana-card flex cursor-pointer flex-col items-center gap-2 rounded-[12px] px-1 pt-2 pb-2.5 focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2"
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
