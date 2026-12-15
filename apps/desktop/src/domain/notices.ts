// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * What the home page lists of the game's event notices: the wishes, then the
 * events, that have not ended, leaving out those running far longer than a
 * version (beginners' and standing offers).
 */

import { uidRegion } from "@/domain/gameClient"
import { BANNERS, type Banner } from "@/domain/wishes"
import type { GameNotice, Region } from "@/lib/backend/notices"

const DAY = 86_400_000
/** Longer than this, a notice is a standing offer rather than an event. */
export const LONGEST = 120 * DAY
/** Character wishes first, then the second character wish, weapons, chronicled. */
const WISH_ORDER = [301, 400, 302, 500]

export type ShownNotice = GameNotice & {
  /** The bundled data's banner, for a wish it knows. */
  banner?: Banner
  /** The name without the brackets wrapping all of it. */
  label: string
  /** What the title says past the name; empty when nothing. */
  detail: string
}

/** The board defaults to China when the account's region is unknown. */
export function regionOf(uid: number | null): Region {
  return uidRegion(uid) ?? "cn_gf01"
}

/** A name that is only a bracketed name, maybe followed by "wish", as the bare name; others as they are. */
const unwrap = (name: string) =>
  name.match(/^\u300c([^\u300c\u300d]*)\u300d(\u7948\u613f)?$/)?.[1] ?? name

/** The title past the name, without a leading "event:" or colon. */
export function detailOf(notice: Pick<GameNotice, "name" | "title">) {
  const rest = notice.title.startsWith(notice.name)
    ? notice.title.slice(notice.name.length)
    : notice.title
  return rest.replace(/^\s*(\u6d3b\u52a8)?[\uff1a:]\s*/, "").trim()
}

/** The bundled banner a wish notice is for: the same name, its time overlapping. */
export function bannerOf(notice: GameNotice): Banner | undefined {
  const name = notice.name.match(/\u300c([^\u300c\u300d]+)\u300d/)?.[1]
  if (!name) return undefined
  return BANNERS.find(b => b.name === name && b.from < notice.end && b.to > notice.start)
}

/** The adventure rank a notice asks for, from its body; none when it says none past the first. */
export function arGate(notice: GameNotice): number | undefined {
  for (const section of notice.sections) {
    for (const line of section.lines) {
      const match =
        line.match(/\u5192\u9669\u7b49\u9636\s*(?:\u2265|>=)\s*(\d+)/) ??
        line.match(/Adventure Rank\s*(?:\u2265|>=|of)?\s*(\d+)/i)
      if (match) return Number(match[1]) > 1 ? Number(match[1]) : undefined
    }
  }
  return undefined
}

/** A name to compare: lower case, without brackets, quotes and spaces. */
const key = (name: string) =>
  name.toLowerCase().replace(/[\s"'\u300c\u300d\u300e\u300f\u201c\u201d\u2018\u2019]/g, "")

/**
 * The Chinese parts of a name to match on, split at dots and colons: past a
 * bracketed series name leading it, as in "Genius Invokation" before the event's own.
 */
function parts(name: string) {
  const own = name.match(/^\u300c[^\u300d]+\u300d(.+)$/)?.[1] ?? name
  return own
    .split(/[\s\u00b7\u30fb:\uff1a]+/)
    .map(key)
    .filter(part => part.length >= 3 && /[\u4e00-\u9fff]/.test(part))
}

/**
 * Whether an event's name in the game's data and a notice's name are the same
 * event: the same, one holding the other, or sharing a part of their own.
 */
export function sameEvent(a: string, b: string) {
  const [ka, kb] = [key(a), key(b)]
  if (ka === kb) return true
  if (Math.min(ka.length, kb.length) >= 4 && (ka.includes(kb) || kb.includes(ka))) return true
  const pb = parts(b)
  return parts(a).some(part => pb.includes(part))
}

/** The event notice for an event of the game's data, by name; one of the same name first. */
export function noticeFor<T extends GameNotice>(name: string, notices: readonly T[]) {
  const events = notices.filter(n => !n.wish)
  return events.find(n => key(n.name) === key(name)) ?? events.find(n => sameEvent(name, n.name))
}

/** The notices to show at `now`: running ones first, wishes before events, then by end. */
export function shownNotices(notices: readonly GameNotice[], now: number): ShownNotice[] {
  const rank = (n: ShownNotice) => {
    const order = n.banner ? WISH_ORDER.indexOf(n.banner.type) : -1
    return order === -1 ? WISH_ORDER.length : order
  }
  return notices
    .filter(n => n.end > now && n.end - n.start <= LONGEST)
    .map(n => ({
      ...n,
      banner: n.wish ? bannerOf(n) : undefined,
      label: unwrap(n.name),
      detail: detailOf(n),
    }))
    .toSorted(
      (a, b) =>
        Number(a.start > now) - Number(b.start > now) ||
        Number(b.wish) - Number(a.wish) ||
        (a.wish ? rank(a) - rank(b) : 0) ||
        a.end - b.end ||
        a.start - b.start ||
        a.id - b.id,
    )
}

const UTC8 = 8 * 3_600_000
/** Bars closer than this after the one before them go on a row of their own, to leave room for its countdown. */
const ROOM = 3 * DAY
/** A bar starting within this of the end of the one before it follows on from it. */
const FOLLOWS = 3 * 3_600_000

/** Midnight on the server's clock at or before `ms`. */
export const serverMidnight = (ms: number) => Math.floor((ms + UTC8) / DAY) * DAY - UTC8

/**
 * The timeline's rows: wishes first, then events, each in the first row of
 * its kind that ends long enough before it starts, or that it follows on from.
 */
export function timelineRows(notices: readonly ShownNotice[]): ShownNotice[][] {
  const rows: ShownNotice[][] = []
  for (const wish of [true, false]) {
    const own: ShownNotice[][] = []
    for (const notice of notices
      .filter(n => n.wish === wish)
      .toSorted((a, b) => a.start - b.start)) {
      const row = own.find(r => {
        const gap = notice.start - (r.at(-1)?.end ?? 0)
        return gap >= ROOM || Math.abs(gap) < FOLLOWS
      })
      if (row) row.push(notice)
      else own.push([notice])
    }
    rows.push(...own)
  }
  return rows
}

/** Whether `next` follows on from `notice` in a row, so needs no countdown between them. */
export const followedBy = (notice: ShownNotice, next: ShownNotice | undefined) =>
  next !== undefined && Math.abs(next.start - notice.end) < FOLLOWS

/**
 * Whether the time until `notice` starts fits before it, after `prev` in its
 * row. A running `prev` writes its time left in the same gap and goes first,
 * so the gap has to hold both.
 */
export const startFits = (notice: ShownNotice, prev: ShownNotice | undefined, now: number) =>
  prev === undefined ||
  (!followedBy(prev, notice) && (prev.start > now || notice.start - prev.end >= 2 * ROOM))

/** The days the timeline spans: from the day before the earliest start to two days past the latest end. */
export function timelineDays(notices: readonly ShownNotice[], now: number) {
  const from = serverMidnight(Math.min(now, ...notices.map(n => n.start))) - DAY
  const to = serverMidnight(Math.max(now, ...notices.map(n => n.end))) + 3 * DAY
  return { from, days: Math.round((to - from) / DAY) }
}
