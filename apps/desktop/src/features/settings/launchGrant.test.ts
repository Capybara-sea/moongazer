// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { text } from "@/i18n"
import { type LaunchGrant, parseLaunchGrant } from "@/lib/backend/launcher"
import { launchGrantLines } from "./launchGrant"

const t = text.launcher
const ready: LaunchGrant = { available: true, on: true, state: "ready", failure: null }
const off: LaunchGrant = { available: true, on: false, state: null, failure: null }

it("says how the next launch goes only while it is on", () => {
  for (const state of ["missing", "outdated", "moved", "ready"] as const) {
    const lines = launchGrantLines({ ...ready, state }, null, true)
    expect(lines).toEqual({ detail: t.grantStates[state], error: null })
  }
  expect(launchGrantLines(off, null, true)).toEqual({ detail: null, error: null })
  expect(launchGrantLines(off, null, false).detail).toBe(t.grantNoGame)
  expect(launchGrantLines({ ...ready, available: false }, null, true).detail).toBe(
    text.settings.grantUnavailable,
  )
})

it("never says allowed when the last launch still asked", () => {
  for (const [kind, message] of [
    ["task", null],
    ["refused", null],
    ["authorize", null],
    ["unprotected", null],
    ["folder", "C:/Moongazer"],
    ["start", "denied"],
  ] as const) {
    const lines = launchGrantLines({ ...ready, failure: { kind, message } }, null, true)
    expect(lines.detail).toBeNull()
    expect(lines.error).toBeTruthy()
    if (message) expect(lines.error).toContain(message)
  }
  // Left from before it was turned off.
  const before = { ...off, failure: { kind: "task", message: null } }
  expect(launchGrantLines(before, null, true).error).toBeNull()
})

it("says that what was allowed before is still there when it is no longer used", () => {
  const failure = { kind: "unprotected", message: null }
  for (const state of ["ready", "outdated", "moved"] as const) {
    const lines = launchGrantLines({ ...ready, state, failure }, null, true)
    expect(lines).toEqual({ detail: null, error: t.grantUnprotectedLeft })
  }
  const missing = launchGrantLines({ ...ready, state: "missing", failure }, null, true)
  expect(missing.error).toBe(t.grantUnprotected)
})

it("tells a no when turning it on from one when turning it off", () => {
  const declined = (on: boolean) =>
    launchGrantLines(on ? off : ready, { on, kind: "declined", message: "declined" }, true).error
  expect(declined(true)).toBe(t.grantDeclined)
  expect(declined(false)).toBe(text.settings.grantDeclined)
})

it("reads how the grant stands and refuses anything else", () => {
  const failure = { kind: "start", message: "denied" }
  expect(parseLaunchGrant({ ...ready, failure })).toEqual({ ...ready, failure })
  expect(parseLaunchGrant({ ...ready, failure: { kind: "task" } }).failure).toEqual({
    kind: "task",
    message: null,
  })
  expect(() => parseLaunchGrant({ ...ready, state: "granted" })).toThrow()
  expect(() => parseLaunchGrant({ ...ready, failure: "no" })).toThrow()
})
