// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// Run once in the release job, before installing dependencies. Only the reduced list of
// numbered locations is passed to the game data generator.
import { writeFile } from "node:fs/promises"
import { setTimeout as sleep } from "node:timers/promises"
import { isDeepStrictEqual } from "node:util"
import { spincrystalText } from "./manual.ts"
import { list, num, type Raw, record, str } from "./tables.ts"

const ORIGIN = "https://cloud.yuanshen.site"
const WEB_GUEST_SOURCE =
  "https://raw.githubusercontent.com/kongying-tavern/genshin-web-v3/master/src/service/user_request.js"

async function guestAuthorization(): Promise<string> {
  const response = await fetch(WEB_GUEST_SOURCE, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error("Map guest client unavailable")
  const source = await response.text()
  const guest = source.match(
    /function quest_request\(\)[\s\S]*?Authorization:\s*`Basic ([A-Za-z0-9+/=]+)`/,
  )
  if (!guest?.[1]) throw new Error("Map guest client changed")
  return `Basic ${guest[1]}`
}

async function post(path: string, authorization: string, json?: object): Promise<unknown> {
  const body = json
    ? JSON.stringify(json)
    : new URLSearchParams({ grant_type: "client_credentials" })
  const type = json ? "application/json" : "application/x-www-form-urlencoded"
  for (let attempt = 0; ; attempt++) {
    if (attempt) await sleep(1000 * attempt)
    try {
      const response = await fetch(ORIGIN + path, {
        method: "POST",
        headers: { Authorization: authorization, "Content-Type": type },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      })
      if (response.ok) return await response.json()
      await response.body?.cancel()
      if (attempt < 2 && (response.status === 429 || response.status >= 500)) continue
      throw new Error("Map request refused")
    } catch (error) {
      if (attempt >= 2 || !(error instanceof TypeError || error instanceof DOMException))
        throw error
    }
  }
}

function id(row: Raw, key = "id"): number {
  const value = num(row, key)
  if (!Number.isInteger(value) || value < 1 || value > 0xffff_ffff)
    throw new Error("Invalid map ID")
  return value
}

function markers(data: unknown, items: Map<number, number>) {
  const totals = new Map<number, number>()
  const rows = list(data, "markers").map(row => {
    const links = list(row.itemList, "marker items").filter(link => items.has(id(link, "itemId")))
    const [link] = links
    if (!link || links.length !== 1 || row.markerTitle !== spincrystalText.name) {
      throw new Error("Unexpected marker category")
    }
    const itemId = id(link, "itemId")
    const count = num(link, "count")
    if (count !== 0 && count !== 1) throw new Error("Invalid spincrystal count")
    totals.set(itemId, (totals.get(itemId) ?? 0) + count)
    return { id: id(row), itemId, count, content: str(row, "content") }
  })
  for (const [itemId, expected] of items) {
    if ((totals.get(itemId) ?? 0) !== expected) throw new Error("Incomplete category")
  }
  return rows.sort((a, b) => a.id - b.id)
}

export async function fetchSpincrystals() {
  const auth = record(await post("/oauth/token", await guestAuthorization()), "guest login")
  const bearer = `Bearer ${str(auth, "access_token")}`
  async function query(path: string, filter: object) {
    const response = record(await post(`/api/${path}`, bearer, filter), "map result")
    if (response.errorStatus !== 200) throw new Error("Map query failed")
    return response.data
  }

  // A name search alone can include categories from regions not yet on the public map.
  const areas = await query("area/get/list", { parentId: -1, isTraverse: true })
  const visible = new Set(
    list(areas, "areas")
      .filter(a => a.isFinal === true)
      .map(a => id(a)),
  )
  if (!visible.size) throw new Error("No visible regions")
  const catalog = record(
    await query("item/get/list", {
      name: spincrystalText.name,
      areaIdList: [...visible],
      typeIdList: [],
      current: 1,
      size: 100,
    }),
    "item catalog",
  )
  const entries = list(catalog.record, "items")
  if (entries.length !== catalog.total) throw new Error("Incomplete item search")
  const items = new Map<number, number>()
  for (const entry of entries) {
    if (entry.name === spincrystalText.name && visible.has(id(entry, "areaId"))) {
      items.set(id(entry), num(entry, "count"))
    }
  }
  if (!items.size) throw new Error("No spincrystal categories")
  const result = await query("marker/get/list_byinfo", {
    itemIdList: [...items.keys()],
    typeIdList: [],
    areaIdList: [],
    getBeta: 0,
  })
  const rows = markers(result, items)
  const markerIdList = rows.map(row => row.id)
  if (!rows.length || new Set(markerIdList).size !== rows.length)
    throw new Error("Invalid marker list")
  const lookup = await query("marker/get/list_byid", { markerIdList })
  if (!isDeepStrictEqual(rows, markers(lookup, items))) throw new Error("Marker lookup mismatch")

  return rows.map(({ id, count, content }) => {
    const matches = [...content.matchAll(spincrystalText.label)]
    const label = matches[0]?.[1]
    if (!label || matches.length !== 1) throw new Error("Ambiguous spincrystal label")
    const references = Array.from(content.matchAll(spincrystalText.reference), m => Number(m[1]))
    return { id, label, count, references }
  })
}

if (import.meta.main) {
  const file = process.argv[2]
  if (!file) {
    console.warn("::warning::Map output path missing. Map buttons will be hidden.")
    process.exitCode = 1
  } else {
    try {
      const rows = await fetchSpincrystals()
      await writeFile(file, JSON.stringify(rows), { flag: "wx" })
      console.log("Verified %d spincrystal locations", rows.length)
    } catch {
      // OAuth and map responses must not reach the job log.
      console.warn("::warning::Kongying Tavern lookup failed. Map buttons will be hidden.")
      process.exitCode = 1
    }
  }
}
