// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import assert from "node:assert/strict"
import { test } from "node:test"
import { format } from "node:util"
import { fetchSpincrystals } from "./kongying.ts"
import { spincrystalText } from "./manual.ts"
import { matchMarkers, spincrystalMarkers } from "./spincrystalMarkers.ts"

const first = `${spincrystalText.name}·\u5176\u4e00`
const hundredth = `${first}\u767e`
const items = [
  { id: 101, key: "RadiantSpincrystal1", label: first },
  { id: 307, key: "RadiantSpincrystal100", label: hundredth },
  { id: 400, key: "RadiantSpincrystal2", label: "shop", hint: spincrystalText.shop },
  { id: 501, key: "RadiantSpincrystalSpecialI", label: "special" },
]
const one = { id: 15, label: first, count: 1, references: [] }
const main = { id: 23, label: hundredth, count: 1, references: [17] }
const other = { id: 17, label: hundredth, count: 0, references: [23] }

test("only the material IDs and ordered location IDs survive the two map queries", async t => {
  const name = spincrystalText.name
  const rows = [one, main, other].map(({ id, label, count, references }) => ({
    id,
    markerTitle: name,
    content: `\u3010${label}\u3011${references.map(id => `\uff08ID\uff1a${id}\uff09`).join("")}`,
    itemList: [{ itemId: 42, count }],
  }))
  const markerLookup = [...rows].reverse()
  const responses = new Map<string, unknown>([
    [
      "/api/area/get/list",
      [
        { id: 7, isFinal: true },
        { id: 8, isFinal: false },
      ],
    ],
    ["/api/item/get/list", { total: 1, record: [{ id: 42, areaId: 7, name, count: 2 }] }],
    ["/api/marker/get/list_byinfo", rows],
    ["/api/marker/get/list_byid", markerLookup],
  ])
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    if (path.endsWith("/src/service/user_request.js")) {
      assert.equal(init.method, undefined)
      return new Response(
        "function quest_request() { return { headers: { Authorization: `Basic c3ludGhldGljOnZhbHVl` } } }",
      )
    }
    assert.equal(init.method, "POST")
    if (path === "/oauth/token") {
      assert.equal(String(init.body), "grant_type=client_credentials")
      return Response.json({ access_token: "synthetic" })
    }
    const filter = JSON.parse(String(init.body))
    if (path === "/api/item/get/list") assert.deepEqual(filter.areaIdList, [7])
    if (path === "/api/marker/get/list_byinfo") assert.deepEqual(filter.itemIdList, [42])
    if (path === "/api/marker/get/list_byid") assert.deepEqual(filter.markerIdList, [15, 17, 23])
    return Response.json({ errorStatus: 200, data: responses.get(path) })
  })
  const markers = await fetchSpincrystals()
  assert.deepEqual(matchMarkers(items, markers), { 101: [15], 307: [17, 23] })
  responses.set(
    "/api/marker/get/list_byid",
    rows.map(m => ({ ...m, content: "changed" })),
  )
  await assert.rejects(fetchSpincrystals(), /mismatch/)
  responses.set("/api/marker/get/list_byid", markerLookup)
  const [a, b] = rows
  assert.ok(a && b)
  a.content += b.content
  await assert.rejects(fetchSpincrystals(), /Ambiguous/)
})

test("authentication failures do not retry or expose the response", async t => {
  const body = "private-response-marker"
  const messages: string[] = []
  function capture(...args: unknown[]) {
    messages.push(format(...args))
  }
  t.mock.method(console, "log", capture)
  t.mock.method(console, "info", capture)
  t.mock.method(console, "debug", capture)
  t.mock.method(console, "warn", capture)
  t.mock.method(console, "error", capture)

  const mock = t.mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("/src/service/user_request.js")
      ? new Response("function quest_request() { Authorization: `Basic c3ludGhldGljOnZhbHVl` }")
      : new Response(body, { status: 401 }),
  )
  await assert.rejects(fetchSpincrystals(), { message: "Map request refused" })
  assert.equal(mock.mock.callCount(), 2)
  assert.ok(!messages.some(message => message.includes(body)), "response body reached the console")
})

test("a changed guest login format stops before querying the map", async t => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("function quest_request() { return null }"),
  )
  await assert.rejects(fetchSpincrystals(), /guest client changed/)
  assert.equal(mock.mock.callCount(), 1)
})

test("a transient error is retried with a bound", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("/src/service/user_request.js")
      ? new Response("function quest_request() { Authorization: `Basic c3ludGhldGljOnZhbHVl` }")
      : new Response(null, { status: 503 }),
  )
  await assert.rejects(fetchSpincrystals(), /refused/)
  assert.equal(mock.mock.callCount(), 4)
})

test("reject the whole map on bad coverage, IDs or conflicting assignments", () => {
  for (const rows of [
    [one],
    [one, main],
    [one, main, { ...other, id: one.id }],
    [one, main, { ...other, count: 1 }],
    [one, main, { ...other, references: [] }],
    [one, main, { ...other, label: "unknown" }],
    [one, main, { ...other, label: "shop" }],
    ...[0, -1, 1.2, 0x1_0000_0000].map(id => [{ ...one, id }, main, other]),
  ])
    assert.throws(() => matchMarkers(items, rows))
})

test("every build without valid input produces an empty mapping", async t => {
  const warning = t.mock.method(console, "warn", () => {})
  assert.deepEqual(await spincrystalMarkers(items, undefined), {})
  assert.equal(warning.mock.callCount(), 0)
  assert.deepEqual(await spincrystalMarkers(items, import.meta.filename), {})
  assert.equal(warning.mock.callCount(), 1)
})
