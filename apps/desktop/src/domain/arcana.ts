// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The Lunar Arcana page's data: the 22 cards from the table `cargo xtask gen-data` builds, how
 * many of each an account holds, and the Box code the Lunar Arcana exchange site imports.
 */

import { collection as data } from "@/domain/gameData"
import type { Account } from "./account"

export type ArcanumInfo = {
  /** The card's number in the export, 1-22. */
  id: number
  name: string
  /** The game's full name, "Lunar Arcanum I: The Magician". */
  full: string
  /** The compact face and the full art. */
  icon: string
  art: string
}

const table: { arcana: ArcanumInfo[] } = data

export const ARCANA = table.arcana
export const ARCANA_BACK = "UI_RoleCombat_Tarot_Back"
export const ARCANA_BACKGROUND = "UI_Bg_RoleCombat_Tarot_01"
/** The kinds held at once that each tier of the achievement "Magnum Opus" asks for. */
export const ARCANA_TIERS = [1, 12, 22]
/** The most copies of one card a Box code records. */
export const BOX_CAP = 9

export type ArcanaFilter = "all" | "held" | "missing" | "duplicate"

export type ArcanumRow = { info: ArcanumInfo; count: number }

export type ArcanaView = {
  rows: ArcanumRow[]
  /** Cards held at least once, and copies in all. */
  kinds: number
  copies: number
  /** Kinds over the Box code's cap, and the copies it records. */
  capped: number
  boxCopies: number
}

/** Undefined when the snapshot did not read the cards. */
export function arcanaView(account: Account): ArcanaView | undefined {
  const held = account.endgame?.theater?.arcana
  if (!held) return undefined
  const rows = ARCANA.map(info => ({ info, count: Math.max(0, held.get(info.id) ?? 0) }))
  const sum = (of: (count: number) => number) => rows.reduce((all, row) => all + of(row.count), 0)
  return {
    rows,
    kinds: rows.filter(row => row.count > 0).length,
    copies: sum(count => count),
    capped: rows.filter(row => row.count > BOX_CAP).length,
    boxCopies: sum(count => Math.min(count, BOX_CAP)),
  }
}

export function listedArcana(view: ArcanaView, filter: ArcanaFilter) {
  return view.rows.filter(
    ({ count }) =>
      filter === "all" ||
      (filter === "held" && count > 0) ||
      (filter === "missing" && count === 0) ||
      (filter === "duplicate" && count > 1),
  )
}

/** Each tier filled over its own range of kinds (0-1, 1-12, 12-22), from 0 to 1. */
export function tierFills(kinds: number) {
  return ARCANA_TIERS.map((tier, i) => {
    const from = ARCANA_TIERS[i - 1] ?? 0
    return Math.min(1, Math.max(0, (kinds - from) / (tier - from)))
  })
}

const ROMAN: [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
]

/** 1-39 in Roman numerals, as the cards are numbered. */
export function roman(n: number) {
  let left = n
  let out = ""
  for (const [value, digits] of ROMAN) {
    for (; left >= value; left -= value) out += digits
  }
  return out
}

const BOX_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
/** Copies each card keeps back, which the site does not offer to trade. */
const BOX_KEEP = 1

/**
 * The Box code of the exchange site's format version 0, which its "My" page imports: the 22
 * counts, each capped at 9, in a full Box with no other blocks. Written from the format's
 * description; it holds no UID.
 */
export function boxCode(counts: readonly number[]): string {
  const capped = counts.map(count => Math.min(BOX_CAP, Math.max(0, Math.trunc(count))))
  const width = Math.max(0, ...capped)
    .toString(2)
    .replace(/^0$/, "").length
  // Version 0, no quick-trade block, no "not wanted" marks, full Box mode.
  let bits = `00000${bin(BOX_KEEP, 2)}${bin(width, 3)}`
  if (width > 0) bits += capped.map(count => bin(count, width)).join("")
  bits += bin(crc10(bits), 10)
  // A leading 1 keeps the leading zeros; then five bits a character, from the right.
  const marked = `1${bits}`
  const padded = marked.padStart(Math.ceil(marked.length / 5) * 5, "0")
  let code = ""
  for (let at = 0; at < padded.length; at += 5) {
    code += BOX_ALPHABET[Number.parseInt(padded.slice(at, at + 5), 2)]
  }
  return code
}

function bin(value: number, width: number) {
  return value.toString(2).padStart(width, "0")
}

/** CRC-10, polynomial 0x233, starting at 0x3FF, bit by bit with no reflection or final XOR. */
function crc10(bits: string) {
  let crc = 0x3ff
  for (const bit of bits) {
    const top = (crc >> 9) ^ Number(bit)
    crc = (crc << 1) & 0x3ff
    if (top) crc ^= 0x233
  }
  return crc
}
