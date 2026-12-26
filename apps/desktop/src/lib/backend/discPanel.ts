// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Lang } from "@/i18n"
import { call, isOneOf, isRecord, protocolError } from "./shared"

type Names = [string, string][]
export type DiscVocabulary = { agents: Names; sets: Names; labels: Names; icons: number[][] }
export type DiscStat = { key?: string; value: number; percent: boolean }
const views = ["unknown", "agent", "equipment", "disc"] as const
const actions = ["unknown", "equipped", "candidate"] as const

export type DiscPanel = {
  view: (typeof views)[number]
  agent?: string
  wheel: (string | undefined)[]
  bonuses: string[]
  action: (typeof actions)[number]
  set?: string
  slot?: string
  level?: number
  cap?: number
  main?: DiscStat
  stats: DiscStat[]
}

function invalid(): never {
  throw protocolError("drive disc panel")
}

function key(index: unknown, choices: Names) {
  if (index === null) return undefined
  if (typeof index !== "number" || !Number.isInteger(index)) invalid()
  return choices[index]?.[0] ?? invalid()
}

function stat(raw: unknown, labels: Names): DiscStat {
  if (
    !isRecord(raw) ||
    typeof raw.percent !== "boolean" ||
    typeof raw.value !== "number" ||
    !Number.isFinite(raw.value) ||
    raw.value <= 0 ||
    raw.value > 10000
  )
    invalid()
  const name = key(raw.label, labels)
  return {
    key: name && name + (raw.percent ? "_" : ""),
    value: raw.value,
    percent: raw.percent,
  }
}

function integer(n: unknown, min: number, max: number) {
  if (n === null) return undefined
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) invalid()
  return n
}

export async function readDiscPanel(
  words: DiscVocabulary,
  language: Lang,
  delayMs = 0,
): Promise<DiscPanel | null> {
  const raw = await call("read_disc_panel", {
    english: language === "en",
    delayMs,
    words: {
      agents: words.agents.map(([, name]) => name),
      sets: words.sets.map(([, name]) => name),
      labels: words.labels.map(([, name]) => name),
      icons: words.icons,
    },
  })
  if (raw === null) return null
  if (
    !isRecord(raw) ||
    !isOneOf(views, raw.view) ||
    !isOneOf(actions, raw.action) ||
    !Array.isArray(raw.wheel) ||
    raw.wheel.length !== 6 ||
    !Array.isArray(raw.bonuses) ||
    raw.bonuses.length > 3 ||
    !Array.isArray(raw.stats) ||
    raw.stats.length > 4
  )
    invalid()
  const cap = integer(raw.cap, 9, 15)
  if (cap && cap % 3 !== 0) invalid()
  const slot = integer(raw.slot, 1, 6)
  return {
    view: raw.view,
    action: raw.action,
    agent: key(raw.agent, words.agents),
    wheel: raw.wheel.map(id => key(id, words.sets)),
    bonuses: raw.bonuses.map(id => key(id, words.sets) ?? invalid()),
    set: key(raw.set, words.sets),
    slot: slot?.toString(),
    cap,
    level: integer(raw.level, 0, cap ?? 15),
    main: raw.main === null ? undefined : stat(raw.main, words.labels),
    stats: raw.stats.map(s => stat(s, words.labels)),
  }
}
