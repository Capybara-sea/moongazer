// SPDX-License-Identifier: MIT

import { Button, ButtonGroup, Popover } from "@heroui/react"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { achievementDetails } from "@/domain/achievements"
import { anecdoteInfo, anecdoteMainId, characterName } from "@/domain/anecdotes"
import { artifactIcon } from "@/domain/builds"
import { furnishingInfo } from "@/domain/furnishing"
import { overview } from "@/domain/gameData"
import { type Artifact, artifacts as parseArtifacts, SLOTS } from "@/domain/good"
import { lookup, materialData } from "@/domain/names"
import { ArtifactStats } from "@/features/artifacts/ArtifactCard"
import { lang, text } from "@/i18n"
import { dailyHarvest, type HarvestChange, harvestDays } from "@/lib/backend/harvest"
import { isRecord, toBackendError } from "@/lib/backend/shared"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"

const t = text.harvest
const dateKey = (date: Date) => date.toISOString().slice(0, 10)
const monthStart = (day: string) => new Date(Date.parse(`${day.slice(0, 7)}-01T00:00:00Z`))
const monthShift = (month: Date, shift: number) =>
  new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + shift, 1))
const monthLabel = new Intl.DateTimeFormat(lang, {
  year: "numeric",
  month: "long",
  timeZone: "UTC",
})
const weekdayLabel = new Intl.DateTimeFormat(lang, { weekday: "narrow", timeZone: "UTC" })
const weekdays = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)))

type Controls = {
  uid: number | null
  day: string
  today: string
  onDay: (day: string) => void
  checked: boolean
  onChecked: (checked: boolean) => void
  revision: string
}

export function HarvestControls({
  uid,
  day,
  today,
  onDay,
  checked,
  onChecked,
  revision,
}: Controls) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => monthStart(day))
  const [dates, setDates] = useState<{ key: string; days?: Set<string>; error?: string }>()
  const from = dateKey(month)
  const to = dateKey(monthShift(month, 1))
  const dateRequest = [uid, from, revision].join(":")

  useEffect(() => {
    if (!open || uid === null) return
    let current = true
    void harvestDays(uid, from, to).then(
      days => {
        if (current) setDates({ key: dateRequest, days: new Set(days) })
      },
      error => {
        if (current) setDates({ key: dateRequest, error: toBackendError(error).message })
      },
    )
    return () => {
      current = false
    }
  }, [open, uid, from, to, dateRequest])

  const currentDates = dates?.key === dateRequest ? dates : undefined
  const firstColumn = (month.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate()
  const cells = Array.from(
    { length: count },
    (_, i) => from.slice(0, 8) + String(i + 1).padStart(2, "0"),
  )

  return (
    <fieldset aria-label={t.label} className="flex min-w-0 items-stretch">
      <Button
        variant={checked ? "primary" : "secondary"}
        isDisabled={uid === null}
        aria-pressed={checked}
        className="rounded-r-none"
        onPress={() => onChecked(!checked)}
      >
        {t.label}
      </Button>
      <Popover
        isOpen={open}
        onOpenChange={next => {
          if (next) {
            setMonth(monthStart(day))
            setDates(undefined)
          }
          setOpen(next)
        }}
      >
        <Button
          variant={checked ? "primary" : "secondary"}
          isDisabled={uid === null}
          aria-label={`${t.date} · ${day === today ? t.today : day}`}
          className="rounded-l-none border-l border-current/20 px-2"
        >
          {day === today ? t.today : day}
          <ChevronDown size={13} aria-hidden />
        </Button>
        <Popover.Content
          placement="bottom end"
          offset={6}
          className="glass max-w-[calc(100vw-32px)] rounded-[12px] border border-border bg-(--overlay-glass,var(--overlay)) shadow-(--pop-shadow)"
        >
          <Popover.Dialog
            aria-label={t.date}
            className="w-[276px] max-w-full space-y-2 p-3 outline-none"
          >
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                isIconOnly
                aria-label={t.previous}
                onPress={() => setMonth(monthShift(month, -1))}
              >
                <ChevronLeft size={17} />
              </Button>
              <span className="text-[13px] font-semibold">{monthLabel.format(month)}</span>
              <Button
                variant="ghost"
                isIconOnly
                aria-label={t.next}
                isDisabled={dateKey(month) >= dateKey(monthStart(today))}
                onPress={() => setMonth(monthShift(month, 1))}
              >
                <ChevronRight size={17} />
              </Button>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {weekdays.map(weekday => (
                <span key={dateKey(weekday)} className="py-1 text-[11px] text-muted">
                  {weekdayLabel.format(weekday)}
                </span>
              ))}
              {cells.map((date, i) => {
                const hasData = currentDates?.days?.has(date) ?? false
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={!hasData}
                    aria-label={date}
                    aria-pressed={date === day}
                    style={i === 0 ? { gridColumnStart: firstColumn + 1 } : undefined}
                    onClick={() => {
                      onDay(date)
                      onChecked(true)
                      setOpen(false)
                    }}
                    className={cn(
                      "h-8 rounded-lg text-[12px] tabular-nums outline-accent focus-visible:outline-2",
                      !hasData
                        ? "text-muted opacity-40"
                        : date === day
                          ? "bg-accent font-semibold text-accent-foreground"
                          : "bg-(--accent-soft) font-semibold text-foreground hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>
            <div aria-live="polite" className="min-h-4 text-[11px] text-muted">
              {!currentDates && t.loading}
              {currentDates?.error && t.datesFailed}
            </div>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    </fieldset>
  )
}

const resourceKeys = [
  "Primogem",
  "GenesisCrystal",
  "GenesisCrystals",
  "IntertwinedFate",
  "AcquaintFate",
  "MasterlessStarglitter",
  "MasterlessStardust",
  "SanctifyingElixir",
  "DustOfEnlightenment",
  "HerosWit",
  "AdventurersExperience",
  "WanderersAdvice",
  "Mora",
  "OriginalResin",
  "FragileResin",
  "TransientResin",
  "CondensedResin",
  "SanctifyingUnction",
  "SanctifyingEssence",
]
const resourceOrder = new Map(resourceKeys.map((key, index) => [key, index]))
const resinTypes = new Set(["角色突破素材", "角色培养素材", "角色天赋素材", "武器突破素材"])

type Row = HarvestChange & {
  name: string
  icon?: string
  rarity?: number
  resource?: number
  percent?: number
}
type Group = { title: string; rows: Row[]; artifacts?: boolean }

const cities: Record<string, { name: string }> = overview.cities
const areas: Record<string, { city: number; total: number }> = overview.areas
const fields: Record<string, string> = t.fields
const explorationGain = new Intl.NumberFormat(lang, {
  style: "percent",
  maximumFractionDigits: 3,
  signDisplay: "always",
})
const hiddenSections = new Set([
  "gi_tasks",
  "gi_collections",
  "gi_wardrobe",
  "gi_achievement_times",
])

function fieldName(key: string) {
  if (Object.hasOwn(fields, key)) return fields[key]
  if (/^\d+$/.test(key)) return `#${key}`
}

function pathLabel(path: string[]) {
  const full = path.join(".")
  if (Object.hasOwn(fields, full)) return fields[full]
  const parts = path.map(fieldName)
  return parts.every(part => part !== undefined) ? parts.join(" · ") : undefined
}

function materialRow(row: HarvestChange, key: string): Row {
  return { ...row, ...materialData(key), resource: resourceOrder.get(key) }
}

function labelFor(section: string, row: HarvestChange): Row | undefined {
  const [first = "", second, third] = row.path
  if (section === "materials" && first) return materialRow(row, first)
  if (section === "gi_player" && first === "resin") return materialRow(row, "OriginalResin")
  if (section === "artifacts" && row.path.length === 3 && /^\d+$/.test(third ?? "")) {
    const set = lookup("artifactSets", first)
    const slot =
      second && Object.hasOwn(t.slots, second) ? t.slots[second as keyof typeof t.slots] : second
    return {
      ...row,
      name: [set.name, slot].filter(Boolean).join(" · "),
      icon: artifactIcon(first, SLOTS.find(slot => slot === second) ?? "flower"),
      rarity: Number(third),
    }
  }
  if (first && (section === "characters" || section === "gi_characters" || section === "weapons")) {
    const item = lookup(section === "weapons" ? "weapons" : "characters", row.label ?? first)
    const field = pathLabel(row.path.slice(1))
    if (field === undefined) return
    return {
      ...row,
      name: [item.name, field].filter(Boolean).join(" · "),
      icon: item.icon,
    }
  }
  if (first && (section === "gi_achievement_progress" || section === "gi_achievements")) {
    const details = achievementDetails(Number(first))
    const field = pathLabel(row.path.slice(1))
    if (!details || field === undefined || !(row.increased > 0 || row.added > 0)) return
    return {
      ...row,
      name: [details.title, field].filter(Boolean).join(" · "),
      icon: details.icon,
      decreased: 0,
      removed: 0,
      changed: 0,
    }
  }
  if (section === "gi_exploration" && first === "explore" && second && !third) {
    const area = areas[second]
    if (!area?.total || row.increased <= 0) return
    return {
      ...row,
      name: [cities[area.city]?.name, t.area(second)].filter(Boolean).join(" · "),
      percent: row.increased / area.total,
      decreased: 0,
      removed: 0,
      changed: 0,
    }
  }
  if (section === "mg_furnishings" && first && !second) {
    const furnishing = furnishingInfo(Number(first))
    return furnishing && { ...row, ...furnishing }
  }
  const label = pathLabel(row.path)
  if (label === undefined) return
  return { ...row, name: label || t.whole }
}

function anecdoteRows(changes: HarvestChange[]): Row[] {
  const seen = new Set<number>()
  const byCharacter = new Map<string, Row>()
  for (const change of changes) {
    if (change.added <= 0 || change.path.length !== 1 || !/^\d+$/.test(change.path[0] ?? ""))
      continue
    const id = anecdoteMainId(Number(change.path[0]))
    if (seen.has(id)) continue
    seen.add(id)
    const character = anecdoteInfo(id)?.character
    const key = character ?? String(id)
    const row = byCharacter.get(key)
    if (row) {
      row.added += 1
    } else {
      byCharacter.set(key, {
        path: [key],
        name: character ? characterName(character) : t.unknownAnecdote(id),
        icon: character ? lookup("characters", character).icon : undefined,
        increased: 0,
        decreased: 0,
        added: 1,
        removed: 0,
        changed: 0,
      })
    }
  }
  return [...byCharacter.values()]
}

function groupChanges(sections: Record<string, HarvestChange[]>): Group[] {
  const resources: Row[] = []
  const upgrades: Row[] = []
  const artifacts: Row[] = []
  const other: Group[] = []
  const hasMaterialResin = sections.materials?.some(row => row.path[0] === "OriginalResin")
  const earnedAchievements = (sections.gi_achievements ?? []).flatMap(
    change => labelFor("gi_achievements", change) ?? [],
  )
  for (const [section, changes] of Object.entries(sections)) {
    if (hiddenSections.has(section) || section === "gi_achievements") continue
    if (!Object.hasOwn(t.sections, section) && section !== "artifacts") continue
    if (section === "gi_anecdotes") {
      const rows = anecdoteRows(changes)
      if (rows.length) other.push({ title: t.sections.gi_anecdotes, rows })
      continue
    }
    const rows: Row[] = []
    for (const change of changes) {
      const key = change.path[0]
      if (section === "gi_player" && key === "resin" && hasMaterialResin) continue
      const row = labelFor(section, change)
      if (!row) continue
      const type = section === "materials" && key ? materialData(key).typeId : undefined
      if (section === "artifacts") artifacts.push(row)
      else if (row.resource !== undefined || type === "角色经验素材") resources.push(row)
      else if (type && resinTypes.has(type)) upgrades.push(row)
      else rows.push(row)
    }
    if (section === "gi_achievement_progress") rows.push(...earnedAchievements)
    if (rows.length) {
      const title = Object.hasOwn(t.sections, section)
        ? t.sections[section as keyof typeof t.sections]
        : section
      other.push({ title, rows })
    }
  }
  if (!sections.gi_achievement_progress && earnedAchievements.length) {
    other.push({
      title: t.sections.gi_achievement_progress,
      rows: earnedAchievements,
    })
  }
  resources.sort((a, b) => (a.resource ?? 999) - (b.resource ?? 999))
  artifacts.sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0))
  return [
    { title: t.resources, rows: resources },
    { title: t.upgrades, rows: upgrades },
    {
      title: t.artifacts,
      rows: artifacts,
      artifacts: true,
    },
    ...other,
  ].filter(group => group.artifacts || group.rows.length > 0)
}

export function HarvestPanel({
  uid,
  day,
  revision,
}: {
  uid: number
  day: string
  revision: string
}) {
  const [full, setFull] = useState(false)
  const [loaded, setLoaded] = useState<{
    key: string
    scope: string
    data?: Awaited<ReturnType<typeof dailyHarvest>>
    error?: string
  }>()
  const scope = [uid, day].join(":")
  const key = [scope, full, revision].join(":")
  useEffect(() => {
    let current = true
    void dailyHarvest(uid, day, full).then(
      data => {
        if (current) setLoaded({ key, scope, data })
      },
      error => {
        if (current) setLoaded({ key, scope, error: toBackendError(error).message })
      },
    )
    return () => {
      current = false
    }
  }, [uid, day, full, key, scope])
  const result = loaded?.key === key ? loaded : undefined
  const data = result ? result.data : loaded?.scope === scope ? loaded.data : undefined
  const groups = data ? groupChanges(data.sections) : []
  return (
    <Panel>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {day} · {t.label}
        </h2>
      </header>
      <div aria-live="polite" className="space-y-3 text-[13px]">
        {!result && <p className="text-muted">{t.loading}</p>}
        {result?.error && (
          <p className="text-danger">
            {t.failed} · {result.error}
          </p>
        )}
        {data?.incomplete && <p className="text-muted">{t.partial}</p>}
        {result?.data && data && !groups.some(group => group.rows.length) && (
          <p className="text-muted">
            {!data.observations ? t.noData : !data.compared ? t.noComparison : t.empty}
          </p>
        )}
        {groups.map(group => (
          <HarvestGroup
            key={`${scope}:${group.title}`}
            group={group}
            full={full}
            onFullChange={setFull}
          />
        ))}
      </div>
    </Panel>
  )
}

function HarvestGroup({
  group,
  full,
  onFullChange,
}: {
  group: Group
  full: boolean
  onFullChange: (full: boolean) => void
}) {
  const [allOpen, setAllOpen] = useState(false)
  const hasDetails = group.artifacts && group.rows.some(row => row.artifact_details?.length)
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{group.title}</h3>
        {group.artifacts && (
          <ButtonGroup size="sm" variant="secondary" aria-label={t.artifacts}>
            <Button
              aria-pressed={full}
              className={cn(full && "bg-(--accent-soft) text-(--accent-text)")}
              onPress={() => onFullChange(!full)}
            >
              {t.lowStars}
            </Button>
            <Button
              aria-expanded={allOpen}
              isDisabled={!hasDetails && !allOpen}
              onPress={() => setAllOpen(!allOpen)}
            >
              <ButtonGroup.Separator />
              {allOpen ? t.collapseArtifacts : t.expandArtifacts}
            </Button>
          </ButtonGroup>
        )}
      </div>
      <div
        className={cn(
          "grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] items-start gap-x-2",
          allOpen ? "auto-rows-[8px] grid-flow-row-dense" : "gap-y-2",
        )}
      >
        {group.rows.map(row => {
          const key = JSON.stringify(row.path)
          return allOpen ? (
            <ExpandedArtifactTile key={key} row={row} />
          ) : (
            <HarvestArtifactRow key={key} row={row} />
          )
        })}
      </div>
    </section>
  )
}

const harvestCard = "glass min-w-0 rounded-[12px] border border-border bg-surface"

function ExpandedArtifactTile({ row }: { row: Row }) {
  const card = useRef<HTMLDivElement>(null)
  const [span, setSpan] = useState(1)
  useLayoutEffect(() => {
    const element = card.current
    if (!element) return
    const measure = () => setSpan(Math.ceil(element.getBoundingClientRect().height / 8) + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div className="min-w-0" style={{ gridRowEnd: `span ${span}` }}>
      <div ref={card} className={harvestCard}>
        <HarvestCard row={row} />
        {row.artifact_details?.length ? <ArtifactDetails details={row.artifact_details} /> : null}
      </div>
    </div>
  )
}

function HarvestArtifactRow({ row }: { row: Row }) {
  const details = row.artifact_details
  if (!details?.length) {
    return (
      <div className={harvestCard}>
        <HarvestCard row={row} />
      </div>
    )
  }
  return (
    <Popover>
      <Button
        variant="secondary"
        className={cn(
          harvestCard,
          "group h-auto w-full min-w-0 justify-start whitespace-normal p-0 text-foreground active:transform-none data-[pressed=true]:transform-none",
        )}
      >
        <HarvestCard row={row} arrow />
      </Button>
      <Popover.Content
        placement="bottom start"
        offset={-1}
        className="w-(--trigger-width) min-w-0 max-w-[calc(100vw-24px)] rounded-[12px] border border-border bg-(--overlay) p-0 shadow-(--pop-shadow)"
      >
        <Popover.Dialog
          aria-label={row.name}
          className="max-h-[55vh] w-full min-w-0 overflow-y-auto p-0 outline-none"
        >
          <ArtifactDetails details={details} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

type ArtifactMovement = {
  initial: Artifact
  current: Artifact
  added: boolean
  removed: boolean
}

function ArtifactDetails({ details }: { details: NonNullable<HarvestChange["artifact_details"]> }) {
  const byPiece = new Map<string, ArtifactMovement>()
  for (const [index, detail] of details.entries()) {
    const [before] = parseArtifacts([detail.before])
    const [after] = parseArtifacts([detail.after])
    const artifact = after ?? before
    if (!artifact) continue
    const raw = detail.after ?? detail.before
    const id =
      isRecord(raw) && typeof raw.gi_guid === "string" && raw.gi_guid
        ? `guid:${raw.gi_guid}`
        : `event:${index}`
    const held = byPiece.get(id)
    byPiece.set(id, {
      initial: held?.initial ?? before ?? artifact,
      current: artifact,
      added: held?.added ?? !before,
      removed: !after,
    })
  }
  return (
    <div className="px-2.5 py-1.5">
      {[...byPiece].map(([id, { initial, current, added, removed }]) => (
        <div key={id} className="grid gap-1.5 border-(--separator) border-t py-2">
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
            <span className="font-semibold text-foreground">
              {text.artifacts.level(current.level)}
            </span>
            {added && <span className="text-(--ok)">{t.gain}</span>}
            {removed && <span className="text-(--err)">{t.loss}</span>}
            {current.location && <span>{lookup("characters", current.location).name}</span>}
          </div>
          <ArtifactStats artifact={current} previous={initial} />
        </div>
      ))}
    </div>
  )
}

function HarvestCard({ row, arrow }: { row: Row; arrow?: boolean }) {
  const gain =
    row.percent === undefined
      ? movements("+", row.increased, row.added)
      : explorationGain.format(row.percent)
  const loss = movements("−", row.decreased, row.removed)
  return (
    <span className="flex w-full min-w-0 items-center gap-2.5 px-2.5 py-2 text-left">
      <span aria-hidden className="contents">
        <GameIcon
          icon={row.icon}
          label={row.name}
          className={cn("size-9 rounded-lg", iconTone(row.rarity))}
        />
      </span>
      <span className="min-w-0 grow">
        <span className="block wrap-anywhere font-medium leading-snug">{row.name}</span>
        <span className="flex flex-wrap gap-x-3 text-[12px] tabular-nums">
          {gain && (
            <span className="text-(--ok)">
              <span className="sr-only">{t.gain} </span>
              {gain}
            </span>
          )}
          {loss && (
            <span className="text-(--err)">
              <span className="sr-only">{t.loss} </span>
              {loss}
            </span>
          )}
          {row.changed > 0 && <span className="text-muted">{t.updated(row.changed)}</span>}
        </span>
      </span>
      {arrow && (
        <ChevronDown
          size={14}
          aria-hidden
          className="shrink-0 text-muted group-aria-expanded:rotate-180"
        />
      )}
    </span>
  )
}

function movements(sign: string, amount: number, count: number) {
  return [amount, count]
    .filter(value => value > 0)
    .map(value => sign + formatNumber(value))
    .join(" / ")
}
