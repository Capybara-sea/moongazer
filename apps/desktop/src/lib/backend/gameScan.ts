// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { lang } from "@/i18n"
import { type Game, parseGameFile } from "./games"
import {
  call,
  isNullableNumber,
  isNullableString,
  isNumber,
  isRecord,
  protocolError,
} from "./shared"

export type ScanItem =
  | { kind: "characters" | "weapons"; key: string; level: number }
  | {
      kind: "gear"
      key: string
      level: number
      slot: string
      rarity: number
      main: string
      stats: { key: string; value: number }[]
    }

export type Reading = { key: string | null; level: number | null; stats: [string, number][] }

export async function readGameScreen(
  game: Game,
  names: [string, string][],
  labels: [string, string][],
): Promise<Reading> {
  const value = await call("read_game_screen", { game, names, labels, english: lang === "en" })
  if (
    !isRecord(value) ||
    !isNullableString(value.key) ||
    !isNullableNumber(value.level) ||
    !Array.isArray(value.stats) ||
    !value.stats.every(
      (p): p is [string, number] =>
        Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && isNumber(p[1]),
    )
  ) {
    throw protocolError("game screen")
  }
  return { key: value.key, level: value.level, stats: value.stats }
}

export async function exportGameScan(game: Game, items: ScanItem[]) {
  return parseGameFile(await call("export_game_scan", { game, items }))
}

export async function openDiscScanner() {
  const started = await call("open_disc_scanner")
  if (typeof started !== "boolean") throw protocolError("disc scanner")
  return started
}

export async function latestDiscScan() {
  return parseGameFile(await call("latest_disc_scan"))
}

export async function cancelDiscScan() {
  await call("cancel_disc_scan")
}
