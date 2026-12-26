// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ScanLine, X } from "lucide-react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { gameItem, scanNames } from "@/domain/gameCatalog"
import {
  relicLabels as labels,
  relicMains as mains,
  relicSlot,
  statName,
  relicSubs as subs,
} from "@/domain/gameProfiles"
import { text } from "@/i18n"
import { readGameScreen, type ScanItem } from "@/lib/backend/gameScan"
import type { Game } from "@/lib/backend/games"
import { toBackendError } from "@/lib/backend/shared"
import { useGameStore } from "@/stores/gameStore"
import { ItemArt, Quality } from "./GameCards"

const t = text.games
const inputClass = "mg-field h-9 w-24 rounded-[9px] border bg-(--field-background) px-2.5 tabular"

type Sub = { key: string; value: string }

function ReviewedItem({ game, item }: { game: Game; item: ScanItem }) {
  const art =
    item.kind === "gear"
      ? { ...gameItem(game, "sets", item.key, item.slot), quality: `${item.rarity}★` }
      : gameItem(game, item.kind, item.key)
  return (
    <>
      <ItemArt item={art} className="size-9" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium wrap-anywhere">{art.title}</span>
          <Quality value={art.quality} />
        </div>
        <span className="text-[12px] text-muted tabular wrap-anywhere">
          {t.level} {item.level}
          {item.kind === "gear" &&
            ` · ${relicSlot(item.slot)} · ${statName(item.main, item.slot !== "Head" && item.slot !== "Hands")} · ${item.stats.length} ${t.sub}`}
        </span>
      </div>
    </>
  )
}

export function GameScan({ game, kind }: { game: Game; kind: ScanItem["kind"] }) {
  const { items, busy, preview } = useGameStore(s => s[game])
  const [editing, setEditing] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState("")
  const [key, setKey] = useState("")
  const [level, setLevel] = useState("")
  const [slot, setSlot] = useState("")
  const [rarity, setRarity] = useState(5)
  const [main, setMain] = useState("")
  const [stats, setStats] = useState<Sub[]>([])
  const gear = kind === "gear"
  const group = gear ? "sets" : kind
  const names = scanNames(game, group)
  const max = gear ? rarity * 3 : game === "hsr" ? 80 : 60
  const blocked = busy || !!preview || reading
  const valid =
    key &&
    (!gear || mains[slot]?.includes(main)) &&
    /^\d{1,2}$/.test(level) &&
    Number(level) >= (gear ? 0 : 1) &&
    Number(level) <= max &&
    stats.every(s => Number.isFinite(Number(s.value)) && Number(s.value) > 0) &&
    new Set(stats.map(s => s.key)).size === stats.length
  async function read() {
    setError("")
    setReading(true)
    try {
      const result = await readGameScreen(game, names, gear ? labels : [])
      setKey(result.key ?? "")
      setLevel(result.level === null ? "" : String(result.level))
      setStats([])
      if (gear) {
        const [first, ...rest] = result.stats
        const candidate = first?.[0].replace(/_$/, "")
        setSlot("")
        setMain(candidate ?? "")
        setStats(
          rest
            .filter(([name], i) => subs.includes(name) && rest.findIndex(([k]) => k === name) === i)
            .map(([key, n]) => ({ key, value: String(n) })),
        )
      }
      setEditing(true)
    } catch (e) {
      const kind = toBackendError(e).kind
      setError(
        kind === "noGame" || kind === "changed"
          ? t.noGame
          : kind === "ocr" || kind === "size"
            ? text.loadouts[kind]
            : text.loadouts.capture,
      )
    } finally {
      setReading(false)
    }
  }
  function add() {
    if (!valid) return
    const item: ScanItem =
      kind === "gear"
        ? {
            kind,
            key,
            level: Number(level),
            slot,
            rarity,
            main,
            stats: stats.map(s => ({ key: s.key, value: Number(s.value) })),
          }
        : { kind, key, level: Number(level) }
    // Re-reading a character corrects a level. Equipment can have identical copies.
    const kept = kind === "characters" ? items.filter(i => i.kind !== kind || i.key !== key) : items
    useGameStore
      .getState()
      .update(game, { items: [...kept, { ...item, rowId: crypto.randomUUID() }] })
    setEditing(false)
  }
  return (
    <Panel>
      <CardHeader title={t.scanTitle(t[game][kind])}>
        <Button variant="secondary" isDisabled={blocked} onPress={() => void read()}>
          <ScanLine size={16} aria-hidden />
          {t.readScreen}
        </Button>
      </CardHeader>
      <p className="text-[13px] text-muted" role="status">
        {reading ? t.waitScreen : t.scanHint}
      </p>
      {error && <Notice tone="err" title={error} />}
      {editing && !reading && (
        <>
          <p className="text-[13px]">{gear ? t.reviewRelic : t.review}</p>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <LabeledSelect
              label={t[game][kind]}
              value={key}
              options={[
                { value: "", label: t.choose },
                ...names.map(([value, label]) => ({ value, label, hint: value })),
              ]}
              onChange={setKey}
            />
            <label>
              {t.level}{" "}
              <input
                className={inputClass}
                type="number"
                min={gear ? 0 : 1}
                max={max}
                value={level}
                onChange={e => setLevel(e.currentTarget.value)}
              />
            </label>
            {gear && (
              <>
                <LabeledSelect
                  label={t.quality}
                  value={String(rarity)}
                  options={[5, 4, 3, 2].map(n => ({ value: String(n), label: `${n}★` }))}
                  onChange={v => setRarity(Number(v))}
                />
                <LabeledSelect
                  label={t.slot}
                  value={slot}
                  options={[
                    { value: "", label: t.choose },
                    ...Object.entries(t.hsrSlots).map(([value, label]) => ({ value, label })),
                  ]}
                  onChange={v => {
                    setSlot(v)
                    const options = mains[v] ?? []
                    if (!options.includes(main)) {
                      setMain(options.length === 1 ? (options[0] ?? "") : "")
                    }
                  }}
                />
                <LabeledSelect
                  label={t.main}
                  value={main}
                  isDisabled={!slot}
                  options={[
                    { value: "", label: t.choose },
                    ...(mains[slot] ?? []).map(value => ({
                      value,
                      label: statName(value, slot !== "Head" && slot !== "Hands"),
                    })),
                  ]}
                  onChange={setMain}
                />
              </>
            )}
          </div>
          {gear && (
            <div className="flex flex-wrap items-center gap-2">
              {stats.map((s, i) => {
                const update = (part: Partial<Sub>) =>
                  setStats(stats.map((old, j) => (j === i ? { ...old, ...part } : old)))
                return (
                  <div className="flex items-center gap-1" key={s.key}>
                    <LabeledSelect
                      label={t.sub}
                      value={s.key}
                      options={subs
                        .filter(k => k === s.key || !stats.some(s => s.key === k))
                        .map(value => ({ value, label: statName(value) }))}
                      onChange={key => update({ key })}
                    />
                    <input
                      aria-label={statName(s.key)}
                      type="number"
                      min="0"
                      step="any"
                      className={inputClass}
                      value={s.value}
                      onChange={e => update({ value: e.currentTarget.value })}
                    />
                    {s.key.endsWith("_") && "%"}
                    <Button
                      isIconOnly
                      size="sm"
                      variant="tertiary"
                      aria-label={t.discard}
                      onPress={() => setStats(stats.filter((_, j) => j !== i))}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                )
              })}
              {stats.length < 4 && (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() =>
                    setStats([
                      ...stats,
                      { key: subs.find(k => !stats.some(s => s.key === k)) ?? "hp", value: "" },
                    ])
                  }
                >
                  {t.addSub}
                </Button>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="tertiary" onPress={() => setEditing(false)}>
              {t.cancel}
            </Button>
            <Button isDisabled={blocked || !valid} onPress={add}>
              {t.addScan}
            </Button>
          </div>
        </>
      )}
      {items.length > 0 && (
        <>
          <div className="max-h-48 divide-y divide-(--separator) overflow-y-auto">
            {items.map((item, i) => (
              <div key={item.rowId} className="flex items-center gap-3 py-2 text-[13px]">
                <ReviewedItem game={game} item={item} />
                <Button
                  variant="tertiary"
                  size="sm"
                  isDisabled={blocked}
                  onPress={() =>
                    useGameStore.getState().update(game, { items: items.filter((_, j) => j !== i) })
                  }
                >
                  {t.discard}
                </Button>
              </div>
            ))}
          </div>
          <Button
            className="self-end"
            isDisabled={blocked || editing}
            onPress={() => void useGameStore.getState().exportScan(game)}
          >
            {t.exportScan(items.length)}
          </Button>
        </>
      )}
    </Panel>
  )
}
