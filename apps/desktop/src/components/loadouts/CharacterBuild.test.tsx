// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, expect, it, vi } from "vitest"
import { parseAccount } from "@/domain/account"
import { SLOTS } from "@/domain/good"
import { piece } from "@/domain/loadouts/fixtures/artifacts"
import { catalog, defaultProfile } from "@/domain/loadouts/profiles"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { CharacterBuild } from "./CharacterBuild"
import { ProfilePanel } from "./ProfilePanel"
import { SetComparison } from "./SetComparison"
import { useAnalysis } from "./useAnalysis"

vi.mock("@/lib/route", () => ({ navigate: vi.fn() }))
vi.mock("./useAnalysis", () => ({ useAnalysis: vi.fn() }))

const t = text.loadouts
const key = "KamisatoAyaka"
const character = {
  key,
  level: 90,
  ascension: 6,
  talent: { auto: 9, skill: 9, burst: 9 },
  constellation: 0,
}
const weapon = {
  key: "MistsplitterReforged",
  location: key,
  level: 90,
  ascension: 6,
  lock: false,
  refinement: 1,
}
const set = "BlizzardStrayer"
const equipped = SLOTS.map(slot => ({ ...piece(slot, set), location: key }))
const account = { ...parseAccount({}), artifacts: equipped, weapons: [weapon] }

beforeEach(() => {
  vi.resetAllMocks()
})

it("keeps main stat controls collapsed by default and shows saved constraints", () => {
  const profile = defaultProfile(key)
  const free = renderToStaticMarkup(<ProfilePanel profile={profile} />)
  expect(free.includes(t.lockMains)).toBe(true)
  expect(free.includes(t.editWeights)).toBe(false)
  expect(free.includes(t.rotationHint)).toBe(true)
  const locked = { ...profile, mains: { ...profile.mains, goblet: "atk_" } }
  const saved = renderToStaticMarkup(<ProfilePanel profile={locked} />)
  for (const slot of ["sands", "goblet", "circlet"] as const) {
    expect(free.includes(text.game.slots[slot])).toBe(false)
    expect(saved.includes(text.game.slots[slot])).toBe(true)
  }
  const score = renderToStaticMarkup(<ProfilePanel profile={profile} byScore />)
  expect(score.includes(t.editWeights)).toBe(true)
  expect(score.includes(t.mainHint)).toBe(true)
})

it("keeps the current build but offers no score plan when a weapon is missing", () => {
  const html = renderToStaticMarkup(
    <CharacterBuild character={character} account={{ ...account, weapons: [] }} />,
  )
  expect(html.includes(t.noDamageWeapon)).toBe(true)
  expect(html.includes(t.current)).toBe(true)
  expect(html.includes(t.score)).toBe(false)
  expect(html.includes(t.compare)).toBe(false)
  expect(html.includes(t.toApply)).toBe(false)
})

it.skipIf(!catalog)("does not fall back to scoring when the rotation is unavailable", () => {
  vi.mocked(useAnalysis).mockImplementation(study =>
    study?.kind === "search"
      ? { kind: "search", tested: 1, total: 1, leaders: [], indices: [], rotation: undefined }
      : undefined,
  )
  const html = renderToStaticMarkup(<CharacterBuild account={account} character={character} />)
  expect(html.includes(t.noRotation)).toBe(true)
  expect(html.includes(t.score)).toBe(false)
  expect(html.includes(t.compare)).toBe(false)
})

it.skipIf(!catalog)("orders the five best swaps by the same rotation and hides scores", () => {
  const artifacts = [
    ...equipped,
    ...Array.from({ length: 6 }, (_, i) => piece("flower", set, i + 1)),
  ]
  const rotation = "First"
  vi.mocked(useAnalysis).mockImplementation(study => {
    if (study?.kind === "search") {
      const indices = [0, 1, 2, 3, 4]
      return {
        kind: "search",
        tested: 7,
        total: 7,
        indices,
        rotation,
        leaders: [{ indices, damage: 10000 }],
      }
    }
    if (study?.kind !== "damage") return
    expect(study.builds.every(build => build.rotation === rotation)).toBe(true)
    const numbers = study.builds.length === 2 ? [8000, 10000] : [9800, 9999, 9000, 9900, 9700, 9600]
    expect(study.builds).toHaveLength(numbers.length)
    return {
      kind: "damage",
      rotation,
      values: numbers.map(expected => ({ expected, rotation, attack: 2000, recharge: 120 })),
    }
  })
  const html = renderToStaticMarkup(
    <CharacterBuild account={{ ...account, artifacts }} character={character} />,
  )
  expect(html.includes(t.compare)).toBe(true)
  expect(html.includes(t.altDamage)).toBe(true)
  expect(html.includes(t.score)).toBe(false)
  expect(html.includes(t.rank)).toBe(false)
  expect(html.includes(t.buildRarity)).toBe(false)
  expect(html.includes("+25.00%")).toBe(true)
  expect(html.includes("-0.01%")).toBe(true)
  let previous = -1
  for (const amount of [9999, 9900, 9800, 9700, 9600]) {
    const pos = html.indexOf(formatNumber(amount))
    expect(pos).toBeGreaterThan(previous)
    previous = pos
  }
  expect(html.includes(formatNumber(9000))).toBe(false)
})

it.skipIf(!catalog)(
  "searches across sets without changing saved filters and shows the winning set",
  () => {
    // React server rendering reads the initial snapshot, even after setState.
    const initial = useLoadoutStore.getInitialState()
    const previous = { ...initial }
    const profile = {
      ...defaultProfile(key),
      sets: ["GladiatorsFinale"],
      mains: { sands: "", goblet: "cryo_dmg_", circlet: "" },
      rotation: "Fixed",
    }
    initial.objective = "bySets"
    initial.settings = { overrides: { [key]: profile }, team: [] }
    try {
      let compared = false
      vi.mocked(useAnalysis).mockImplementation(study => {
        if (study?.kind !== "search") return
        compared = true
        expect(study.required).toBe(0)
        expect(study.base.rotation).toBe("Fixed")
        expect(study.slots[3]?.length).toBe(1)
        const indices = [0, 1, 2, 3, 4]
        return {
          kind: "search",
          tested: 1,
          total: 1,
          indices,
          rotation: "Fixed",
          leaders: [{ indices, damage: 12345 }],
        }
      })
      const extra = { ...piece("goblet", set), mainStatKey: "atk_" }
      const html = renderToStaticMarkup(
        <CharacterBuild
          account={{ ...account, artifacts: [...equipped, extra] }}
          character={character}
        />,
      )
      expect(compared).toBe(true)
      expect(html.includes(t.compareSetsHint)).toBe(true)
      expect(html.includes(t.bestDamage)).toBe(true)
      expect(html.includes(formatNumber(12345))).toBe(true)
      expect(html.includes(t.verifyAll)).toBe(false)
      expect(html.includes(t.toApply)).toBe(true)
      expect(initial.settings.overrides[key]?.sets[0]).toBe("GladiatorsFinale")
    } finally {
      Object.assign(initial, previous)
    }
  },
)

it("distinguishes a partial, running or incomplete search from a verified winner", () => {
  const indices = [0, 1, 2, 3, 4]
  const answer = {
    tested: 8,
    total: 10,
    indices,
    rotation: "Test",
    leaders: [{ indices, damage: 10000 }],
  }
  function show(checking: boolean, unavailable = 0, skipped = 0) {
    return renderToStaticMarkup(
      <SetComparison
        inventory={equipped}
        skipped={skipped}
        checking={checking}
        failed={false}
        onToggle={vi.fn()}
        answer={{ ...answer, unavailable, tested: unavailable || skipped ? 10 : 8 }}
      />,
    )
  }
  expect(show(false)).toContain(t.bestSoFar)
  expect(show(false)).toContain(t.verifyAll)
  expect(show(true)).toContain(t.stop)
  expect(show(true)).toContain(t.checkingSets)
  expect(show(false, 2)).toContain(t.unmeasured("2"))
  expect(show(false, 2)).not.toContain(t.verifyAll)
  expect(show(false, 0, 1)).toContain(t.missingArtifactData("1"))
  expect(show(false, 0, 1)).toContain(t.bestSoFar)
})
