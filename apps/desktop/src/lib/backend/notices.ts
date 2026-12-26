// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The game's event notices, read from the in-game announcement board. */

import { call, isNullableNumber, isNumber, isRecord, protocolError } from "@/lib/backend/shared"
import { protocolUrl } from "@/lib/protocolUrl"

/** The board's server names. */
export type Region = "cn_gf01" | "os_usa" | "os_euro" | "os_asia" | "os_cht"

/** A part of a notice's body under one heading; the heading is empty for what comes before the first. */
export type NoticeSection = { heading: string; lines: string[]; images: string[] }

/** One wish or event; times in milliseconds. */
export type GameNotice = {
  id: number
  wish: boolean
  /** The board's short title: an event's name in brackets. */
  name: string
  title: string
  start: number
  end: number
  /** The banner's file under the notice protocol. */
  image: string | null
  sections: NoticeSection[]
}

export type NoticeList = { notices: GameNotice[]; fetchedAt: number | null; failed: boolean }

/** A banner's or picture's address under the backend's notice protocol. */
export const noticeImage = (file: string) => protocolUrl("notice", encodeURIComponent(file))

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(v => typeof v === "string")

function parseSection(value: unknown): NoticeSection {
  if (
    !isRecord(value) ||
    typeof value.heading !== "string" ||
    !isStrings(value.lines) ||
    !isStrings(value.images)
  ) {
    throw protocolError("notice section")
  }
  return { heading: value.heading, lines: value.lines, images: value.images }
}

function parseNotice(value: unknown): GameNotice {
  if (!isRecord(value)) throw protocolError("notice")
  const { id, wish, name, title, start, end, image, sections } = value
  if (
    !isNumber(id) ||
    typeof wish !== "boolean" ||
    typeof name !== "string" ||
    typeof title !== "string" ||
    !isNumber(start) ||
    !isNumber(end) ||
    !(image === null || typeof image === "string") ||
    !Array.isArray(sections)
  ) {
    throw protocolError("notice")
  }
  return { id, wish, name, title, start, end, image, sections: sections.map(parseSection) }
}

export function parseNoticeList(value: unknown): NoticeList {
  if (
    !isRecord(value) ||
    !Array.isArray(value.notices) ||
    !isNullableNumber(value.fetchedAt) ||
    typeof value.failed !== "boolean"
  ) {
    throw protocolError("notices")
  }
  return {
    notices: value.notices.map(parseNotice),
    fetchedAt: value.fetchedAt,
    failed: value.failed,
  }
}

/** The list cached by the last read, without going online. */
export async function cachedNotices(region: Region, lang: "zh" | "en") {
  return parseNoticeList(await call("cached_notices", { region, lang }))
}

/** Reads the list from the board; the cached one, marked failed, when it cannot. */
export async function fetchNotices(region: Region, lang: "zh" | "en") {
  return parseNoticeList(await call("fetch_notices", { region, lang }))
}
