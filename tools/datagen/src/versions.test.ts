// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import assert from "node:assert/strict"
import { test } from "node:test"
import { gameVersion, unlistedVersion } from "./versions.ts"

test("the game version is read from a data commit's message only", () => {
  assert.equal(gameVersion("CNRELWin7.3.0_R50044743_S49994050_D49996788"), "7.3")
  assert.equal(gameVersion("CNRELWin7.10.0_R1_S1_D1"), "7.10")
  assert.equal(gameVersion("Edit README.md"), undefined)
})

test("what Snap.Metadata lacks is the game's version while it is one version behind", () => {
  assert.equal(unlistedVersion(["7.2", "1.0", "7.1"], "7.3"), "7.3")
  assert.equal(unlistedVersion(["7.9", "7.8"], "7.10"), "7.10")
})

test("it has no version once Snap.Metadata has caught up, or is ahead", () => {
  assert.equal(unlistedVersion(["7.2", "7.3"], "7.3"), undefined)
  assert.equal(unlistedVersion(["7.2", "7.4"], "7.3"), undefined)
})

test("it has no version where it could be from a version in between, or the game's is unknown", () => {
  assert.equal(unlistedVersion(["7.1"], "7.3"), undefined)
  assert.equal(unlistedVersion(["7.8"], "8.0"), undefined)
  assert.equal(unlistedVersion(["7.2"], undefined), undefined)
})
