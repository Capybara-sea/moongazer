// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The quests page's data: the Archon Quests' and story quests' acts, the world quests and the
 * hangouts from the table `cargo xtask gen-data` builds, and which of them an account has done.
 */

import { collection as data } from "@/domain/gameData"
import type { Account } from "./account"

export const QUEST_KINDS = ["archon", "story", "world", "hangout"] as const
export type QuestKind = (typeof QUEST_KINDS)[number]

export type QuestInfo = {
  kind: QuestKind
  act?: string
  title: string
  /** A city of the overview's cities; missing for hangouts and a few world quests. */
  city?: number
  /** Main quest ids that finish it; none for a hangout. */
  quests: number[]
  /** A hangout's chapter id. */
  hangout?: number
}

const isKind = (kind: string): kind is QuestKind => QUEST_KINDS.some(k => k === kind)

export const QUESTS: QuestInfo[] = data.quests.flatMap(q =>
  isKind(q.kind) ? [{ ...q, kind: q.kind }] : [],
)

export type QuestStatus = "done" | "progress" | "todo"

export type QuestRow = {
  info: QuestInfo
  /** Missing for a hangout when the snapshot has no hangouts. */
  status?: QuestStatus
  /** Main quests finished of all, or a hangout's endings claimed of all; total 0 when unknown. */
  done: number
  total: number
}

export type QuestView = {
  rows: QuestRow[]
  /** Done of all, by kind; hangouts missing when the snapshot has none. */
  kinds: Partial<Record<QuestKind, { done: number; total: number }>>
  /** All hangout endings claimed of all. */
  endings?: { claimed: number; total: number }
}

/**
 * An act or world quest is done when all its main quests are, under way when one is done or
 * accepted; a hangout act is done when all its endings are claimed, under way when one is.
 * Undefined when the snapshot has no quest list.
 */
export function questView(account: Account): QuestView | undefined {
  const finished = account.collections?.quests
  if (!finished) return undefined
  const active = account.collections?.activeQuests
  const endings = account.collections?.hangoutEndings
  const rows = QUESTS.map((info): QuestRow => {
    if (info.kind === "hangout") {
      if (!endings) return { info, done: 0, total: 0 }
      const { claimed, total } = endings.get(info.hangout ?? 0) ?? { claimed: 0, total: 0 }
      const status = total > 0 && claimed === total ? "done" : claimed > 0 ? "progress" : "todo"
      return { info, status, done: claimed, total }
    }
    const done = info.quests.filter(id => finished.has(id)).length
    const total = info.quests.length
    const started = done > 0 || info.quests.some(id => active?.has(id))
    return { info, status: done === total ? "done" : started ? "progress" : "todo", done, total }
  })
  const kinds: QuestView["kinds"] = {}
  for (const kind of QUEST_KINDS) {
    if (kind === "hangout" && !endings) continue
    const of = rows.filter(r => r.info.kind === kind)
    kinds[kind] = { done: of.filter(r => r.status === "done").length, total: of.length }
  }
  return { rows, kinds, endings: account.collections?.hangouts }
}

export type QuestFilters = {
  kind: "all" | QuestKind
  /** A city id, "other" for none, or "all". */
  city: string
  status: "all" | QuestStatus
  query: string
}

/** The rows the table shows for a kind, a city, a status and a search in the act and title. */
export function listedQuests(view: QuestView, { kind, city, status, query }: QuestFilters) {
  const q = query.trim().toLowerCase()
  return view.rows.filter(
    r =>
      (kind === "all" || r.info.kind === kind) &&
      (city === "all" || String(r.info.city ?? "other") === city) &&
      (status === "all" || r.status === status) &&
      (q === "" || [r.info.act, r.info.title].some(text => text?.toLowerCase().includes(q))),
  )
}
