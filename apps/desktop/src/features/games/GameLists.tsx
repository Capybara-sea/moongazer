// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { LayoutGrid, List } from "lucide-react"
import { useMemo, useRef } from "react"
import { CardHeader } from "@/components/CardHeader"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Pager } from "@/components/Pager"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { Tag } from "@/components/Tag"
import { ViewToggle } from "@/components/ViewToggle"
import { discPlans } from "@/domain/discPlans"
import { activePolicies, policyFor } from "@/domain/discPolicy"
import {
  bannerName,
  bannerStats,
  type DisplayRow,
  type GameView,
  gameRows,
  gearMaxLevel,
} from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { Game, GameProfile } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { usePages } from "@/lib/usePages"
import { useDiscStrategyStore } from "@/stores/discStrategyStore"
import { useGameStore } from "@/stores/gameStore"
import { DiscRatings } from "./DiscRatings"
import { rowAdvice } from "./discAdvice"
import { InventoryCard, Row } from "./GameCards"
import { useDiscAnalysis } from "./useDiscAnalysis"

const t = text.games

const views = [
  { value: "cards", label: text.views.cards, icon: LayoutGrid },
  { value: "list", label: text.views.list, icon: List },
] as const

type Props = { game: Game; profile: GameProfile; view: GameView }
export function GameLists({ game, profile, view }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const filters = useGameStore(s => s[game].filters)
  const query = filters[view] ?? ""
  const layout = filters[`${view}View`] === "list" ? "list" : "cards"
  const quality = filters[`${view}Quality`] ?? "all"
  const slot = view === "gear" ? (filters.slot ?? "all") : "all"
  const level = view === "gear" ? (filters.gearLevel ?? "all") : "all"
  const banner = view === "pulls" ? (filters.banner ?? "all") : "all"
  const discs = game === "zzz" && view === "gear"
  const agent = discs ? filters.discAgent : undefined
  const verdict = discs ? (filters.discVerdict ?? "all") : "all"
  const analysis = useDiscAnalysis(discs ? profile.inventory : undefined)
  function filter(key: string, value: string) {
    useGameStore.getState().update(game, { filters: { ...filters, [key]: value } })
  }
  function clear() {
    const next = { ...filters }
    delete next[view]
    delete next[`${view}Quality`]
    if (view === "gear") {
      delete next.slot
      delete next.gearLevel
      delete next.discAgent
      delete next.discVerdict
    }
    if (view === "pulls") delete next.banner
    useGameStore.getState().update(game, { filters: next })
  }
  // Identical copies of equipment are distinct entries in the imported inventory.
  const settings = useDiscStrategyStore(s => s.settings)
  const baseRows = useMemo(() => {
    const plans = discs ? activePolicies(settings) : undefined
    const inactive =
      plans && discPlans.find(p => p.agent === agent && !plans.some(row => row.agent === agent))
    if (inactive) plans?.push(policyFor(inactive, settings))
    return gameRows(game, profile, view, agent, plans)
  }, [game, profile, view, agent, discs, settings])
  const rows = useMemo(() => {
    const advice = analysis ? rowAdvice(analysis, agent) : undefined
    return baseRows.map((row, position) => ({
      ...row,
      position,
      strategy: advice ? (advice.get(position) ?? {}) : undefined,
    }))
  }, [baseRows, analysis, agent])
  const groups = useMemo(
    () => (view === "pulls" ? bannerStats(game, profile.pulls) : undefined),
    [game, profile, view],
  )
  const qualities = [...new Set(rows.map(r => r.quality ?? t.noRank))]
  const slots = [...new Set(rows.flatMap(r => (r.slot ? [r.slot] : [])))]
  const all = { value: "all", label: t.all }
  const high = game === "hsr" ? "5★" : "S"
  function matchesLevel(row: DisplayRow) {
    if (level === "all") return true
    const cap = gearMaxLevel(game, row.quality)
    if (!cap || row.level === undefined) return false
    return level === "max" ? row.level === cap : row.level < cap
  }
  const needle = query.trim().toLowerCase()
  const shown = rows.filter(
    row =>
      (banner === "all" || row.banner === banner) &&
      (quality === "all" || (row.quality ?? t.noRank) === quality) &&
      (verdict === "all" ||
        (verdict === "upgrade"
          ? !!row.strategy?.upgrade?.gain
          : verdict === "discard" || verdict === "outside"
            ? row.strategy?.decision === verdict
            : (row.rating?.verdict ?? "unrated") === verdict)) &&
      (slot === "all" || row.slot === slot) &&
      matchesLevel(row) &&
      (!needle || [row.title, ...row.details].some(value => value.toLowerCase().includes(needle))),
  )
  if (verdict === "upgrade") {
    shown.sort(
      (a, b) =>
        (b.strategy?.upgrade?.gain ?? 0) - (a.strategy?.upgrade?.gain ?? 0) ||
        (b.strategy?.upgrade?.rare ?? 0) - (a.strategy?.upgrade?.rare ?? 0) ||
        (b.strategy?.upgrade?.chance ?? 0) - (a.strategy?.upgrade?.chance ?? 0),
    )
  } else if (verdict === "low" || verdict === "review") {
    shown.sort((a, b) => (a.rating?.maxRolls ?? 0) - (b.rating?.maxRolls ?? 0))
  } else if (agent && agent !== "all") {
    shown.sort((a, b) => (b.rating?.selected?.score ?? -1) - (a.rating?.selected?.score ?? -1))
  }
  const { visible, page, pages, setPage } = usePages(shown, 24, [
    game,
    profile.uid,
    view,
    query,
    banner,
    quality,
    slot,
    level,
    verdict,
    agent,
  ])
  return (
    <>
      {groups && groups.size > 0 && (
        <Panel>
          <CardHeader title={t.pullsByBanner} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...groups].map(([id, group]) => (
              <div
                key={id}
                className="glass-inset flex flex-col gap-2 rounded-[12px] bg-surface-secondary px-4 py-3 text-[13px] tabular"
              >
                <span className="font-medium">{bannerName(game, id)}</span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
                  <span>
                    {t.pullCount} {formatNumber(group.total)}
                  </span>
                  <Tag tone="gold">
                    {high} × {formatNumber(group.count)}
                  </Tag>
                  <span>
                    {t.since(high)}{" "}
                    {group.uncertain
                      ? text.number.missing
                      : group.count
                        ? formatNumber(group.since)
                        : t.atLeast(formatNumber(group.since))}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-muted">{t.pullHint}</p>
        </Panel>
      )}
      {discs && rows.length > 0 && (
        <DiscRatings
          rows={rows}
          gear={profile.inventory.gear}
          analysis={analysis}
          agent={agent}
          verdict={verdict}
          filter={filter}
        />
      )}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {(qualities.length > 1 || quality !== "all") && (
              <LabeledSelect
                label={t.quality}
                value={quality}
                options={[all, ...qualities.map(value => ({ value, label: value }))]}
                onChange={value => filter(`${view}Quality`, value)}
              />
            )}
            {view === "gear" && (
              <>
                <LabeledSelect
                  label={t.slot}
                  value={slot}
                  options={[all, ...slots.map(value => ({ value, label: value }))]}
                  onChange={value => filter("slot", value)}
                />
                <LabeledSelect
                  label={t.filterLevel}
                  value={level}
                  options={[
                    all,
                    { value: "lower", label: t.lower },
                    { value: "max", label: t.maxed },
                  ]}
                  onChange={value => filter("gearLevel", value)}
                />
              </>
            )}
            {groups && groups.size > 0 && (
              <LabeledSelect
                label={t.banner}
                value={banner}
                options={[
                  all,
                  ...[...groups.keys()].map(value => ({ value, label: bannerName(game, value) })),
                ]}
                onChange={value => filter("banner", value)}
              />
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <SearchBox
              value={query}
              label={view === "pulls" ? t.searchPulls : t.search}
              className="w-[220px]"
              onChange={value => filter(view, value)}
            />
            {view !== "pulls" && (
              <ViewToggle
                label={text.views.label}
                value={layout}
                options={views}
                onChange={value => filter(`${view}View`, value)}
              />
            )}
            <ShownCount shown={shown.length} total={rows.length} format={text.characters.shown} />
          </div>
        </div>
      )}
      {discs && profile.inventory.gear.some(g => g.mainValue === null) && (
        <p className="text-[12px] text-muted">{t.rolls}</p>
      )}
      {visible.length ? (
        <div ref={list} className="scroll-mt-6">
          {view === "pulls" || layout === "list" ? (
            <Panel className="gap-0 divide-y divide-(--separator) py-1.5">
              {visible.map(row => (
                <Row row={row} key={row.position} />
              ))}
            </Panel>
          ) : (
            <div
              className={cn(
                "grid gap-3",
                view === "weapons"
                  ? "grid-cols-[repeat(auto-fill,minmax(250px,1fr))]"
                  : "grid-cols-[repeat(auto-fill,minmax(270px,1fr))]",
              )}
            >
              {visible.map(row => (
                <InventoryCard key={row.position} row={row} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <EmptyState action={rows.length > 0 && <ClearFilters onPress={clear} />}>
          {rows.length
            ? t.noMatch
            : view === "gear" && profile.inventory.fullDiscs
              ? t.noDiscs
              : t.empty}
        </EmptyState>
      )}
      <Pager
        page={page}
        pages={pages}
        onPage={next => {
          setPage(next)
          list.current?.scrollIntoView({ block: "start" })
        }}
      />
    </>
  )
}
