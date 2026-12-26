// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { type DiscVocabulary, readDiscPanel } from "./discPanel"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const reply = vi.mocked(invoke)
const vocab: DiscVocabulary = {
  agents: [["1", "Agent"]],
  sets: [["2", "Set"]],
  labels: [
    ["atk", "ATK"],
    ["def", "DEF"],
  ],
  icons: [],
}
const raw = {
  view: "disc",
  agent: null,
  action: "candidate",
  wheel: [0, 0, null, null, null, null],
  bonuses: [],
  set: 0,
  slot: 4,
  level: 0,
  cap: 15,
  main: { label: 0, percent: true, value: 7.5 },
  stats: [
    { label: 1, percent: false, value: 15 },
    { label: null, percent: true, value: 2.4 },
  ],
}
it("maps bounded indices and units without exposing other OCR fields", async () => {
  reply.mockResolvedValueOnce({ ...raw, other: "ignored" })
  const panel = await readDiscPanel(vocab, "zh")
  expect(reply).toHaveBeenLastCalledWith(
    "read_disc_panel",
    expect.objectContaining({ english: false, delayMs: 0 }),
  )
  expect(panel?.main?.key).toBe("atk_")
  expect(panel?.stats[0]?.key).toBe("def")
  expect(panel?.stats[1]?.key).toBeUndefined()
  expect(panel?.slot).toBe("4")
  expect(panel?.set).toBe("2")
  expect(Object.hasOwn(panel ?? {}, "other")).toBe(false)
  reply.mockResolvedValueOnce(null)
  expect(await readDiscPanel(vocab, "en", 90)).toBeNull()
  expect(reply).toHaveBeenLastCalledWith(
    "read_disc_panel",
    expect.objectContaining({ english: true, delayMs: 90 }),
  )
})
it("rejects impossible ranks, values and vocabulary indices", async () => {
  for (const invalid of [
    { slot: 7 },
    { cap: 11 },
    { level: 13, cap: 12 },
    { agent: 2 },
    { wheel: [0] },
    { set: -1 },
    { action: "preview" },
    { stats: [{ value: 1, percent: false, label: 2 }] },
    { main: { value: NaN, percent: false, label: 0 } },
  ]) {
    reply.mockResolvedValueOnce({ ...raw, ...invalid })
    await expect(readDiscPanel(vocab, "en")).rejects.toMatchObject({ kind: "protocol" })
  }
})
