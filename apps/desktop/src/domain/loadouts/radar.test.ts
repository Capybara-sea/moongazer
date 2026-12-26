// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { artifacts } from "@/domain/good"
import { flower, piece, profile } from "./fixtures/artifacts"
import { readSettings } from "./profiles"
import {
  artifactChanges,
  assessment,
  candidate,
  changeCandidate,
  changedArtifacts,
  matches,
  radar,
  rollChanges,
  setTargets,
  targetsFor,
} from "./radar"
import { forecast, pieceScore } from "./score"

describe("live assessments", () => {
  it("compares unscaled scores across sets in radar deltas, probabilities and live verdicts", () => {
    const worn = { ...flower, setKey: "B", location: "Test" }
    const equal = { ...flower, setKey: "A" }
    const target = { profile, worn: { flower: worn } }
    const row = candidate(equal, target)
    expect(row.comparable).toBe(true)
    expect(row.base).toBeCloseTo(pieceScore(worn, profile.weights))
    expect(row.delta).toBeCloseTo(0)
    expect(assessment(row).prediction?.chance).toBe(0)
    expect(assessment(row).verdict).toBe("hold")
    const last = { ...worn, level: 16, location: "", rolls: undefined }
    const other = candidate(last, { profile, worn: { flower: equal } })
    const result = forecast(last, profile.weights, pieceScore(equal, profile.weights))
    expect(assessment(other).prediction?.chance).toBe(result?.chance)
    expect(other.delta).toBeCloseTo(other.expected - other.base)
  })

  it("keeps a pinned live verdict on its character while radar considers all set owners", () => {
    const keys = ["Anastasya", "Aino"]
    const user = {
      team: [],
      overrides: {
        Anastasya: { ...profile, sets: ["DisenchantmentInDeepShadow"] },
        Aino: profile,
      },
    }
    const inventory = [flower, { ...flower, location: "Anastasya" }]
    const auto = changeCandidate(flower, inventory, user, keys, "")
    const pinned = changeCandidate(flower, inventory, user, keys, "Anastasya")
    expect(auto?.profile.key).toBe("Aino")
    expect(pinned?.profile.key).toBe("Anastasya")
    expect(pinned?.comparable).toBe(true)
    expect(pinned?.expected).toBe(auto?.expected)
    expect(pinned?.rank).toBeLessThan(auto?.rank ?? 0)
    expect(changeCandidate(flower, inventory, user, keys, "Missing")).toBeUndefined()
    expect(matches(flower, targetsFor(inventory, user, keys))).toHaveLength(1)
  })
  it("preserves actual rolls when the level is received before or after the stats", () => {
    const prior = [...flower.substats.slice(0, 3), { key: "eleMas", value: 23 }]
    const changes = [
      { path: ["artifacts", "sample", "level"], before: 16, after: 20, key: null },
      {
        path: ["artifacts", "sample", "gi_rolls"],
        before: "0314243403031424",
        after: flower.rolls,
        key: null,
      },
      {
        path: ["artifacts", "sample", "substats"],
        before: prior,
        after: flower.substats,
        key: null,
      },
    ]
    for (const input of [changes, [...changes].reverse()]) {
      const [change] = artifactChanges({ at: 1, changes: input })
      if (!change) throw new Error("missing enhancement")
      expect(change.kind).toBe("enhanced")
      const rolls = rollChanges(flower, change)
      expect(rolls).toHaveLength(1)
      expect(rolls[0]?.key).toBe("eleMas")
      expect(rolls[0]?.value).toBeCloseTo(23.31)
    }
  })
  it("distinguishes an unlocked fourth line and signed reroll changes from line reordering", () => {
    const start = { ...flower, level: 4, rolls: undefined }
    const changed = {
      kind: "enhanced" as const,
      from: 0,
      at: 1,
      guid: "sample",
      previous: start.substats.slice(0, 3),
    }
    const added = rollChanges(start, changed)
    expect(added.length).toBe(1)
    expect(added[0]?.key).toBe("eleMas")
    const previous = [...flower.substats].reverse()
    const reroll = { kind: "reshaped" as const, at: 2, guid: "sample", previous }
    expect(rollChanges(flower, reroll)).toHaveLength(0)
    previous[0] = { key: "eleMas", value: 69.93 }
    previous[1] = { key: "atk_", value: 5.83 }
    const rolls = rollChanges(flower, reroll)
    expect(rolls.find(stat => stat.key === "eleMas")?.value).toBeCloseTo(-23.31)
    expect(rolls.find(stat => stat.key === "atk_")?.value).toBeCloseTo(5.83)
  })
  it("keeps other main stats in set analysis without suggesting an enhancement", () => {
    const keys = ["KamisatoAyaka", "Kaeya"]
    const settings = { team: [], overrides: Object.fromEntries(keys.map(key => [key, profile])) }
    const targets = targetsFor([], settings, keys)
    const wrong = { ...piece("sands"), mainStatKey: "def_", level: 0 }
    const owners = setTargets(wrong, targets)
    expect(owners.map(row => row.profile.key).join(",")).toBe(keys.join(","))
    expect(matches(wrong, targets)).toHaveLength(0)
    expect(radar([wrong], targets)).toHaveLength(0)
    for (const owner of owners) {
      const row = candidate(wrong, owner)
      expect(row.comparable).toBe(false)
      expect(assessment(row).verdict).toBe("differentMain")
    }
  })
  it("joins all matching owners and checks whether the current piece is still reachable", () => {
    const keys = ["KamisatoAyaka", "Kaeya"]
    const settings = { team: [], overrides: Object.fromEntries(keys.map(key => [key, profile])) }
    const worn = { ...flower, location: keys[0] ?? "" }
    const start = { ...flower, level: 16, rolls: undefined }
    const targets = targetsFor([worn], settings, keys)
    const owners = matches(start, targets)
    expect(owners.length).toBe(2)
    expect(radar([start, flower], targets).length).toBe(1)
    expect(radar([start, flower], targets, true).length).toBe(2)
    const target = owners[0]
    if (!target) throw new Error("missing target")
    expect(assessment(candidate(worn, target)).verdict).toBe("worn")
    expect(candidate(worn, target).delta).toBe(0)
    const weak = {
      ...start,
      substats: ["def", "hp_", "def_", "eleMas"].map(key => ({ key, value: 10 })),
    }
    expect(assessment(candidate(weak, target)).verdict).toBe("hold")
    expect(
      assessment(candidate({ ...start, substats: [{ key: "def", value: 23 }] }, target)).verdict,
    ).toBe("noPrediction")
  })
  it("only follows actual changes, joining fields of a single piece by stable id", () => {
    const changes = [
      { path: ["artifacts", "first", "gi_rolls"], before: "03", after: "0314", key: null },
      { path: ["artifacts", "first", "level"], before: null, after: 4, key: null },
      { path: ["artifacts", "second", "lock"], before: true, after: false, key: null },
      { path: ["artifacts", "third"], before: {}, after: null, key: null },
      { path: ["artifacts", "fourth"], before: null, after: {}, key: null },
      { path: ["artifacts", "fifth", "substats"], before: [], after: [1], key: null },
      { path: ["weapons", "sixth", "level"], before: 1, after: 2, key: null },
    ]
    const rows = artifactChanges({ at: 1, changes })
    expect(rows.map(r => r.kind).join(",")).toBe("enhanced,reshaped,obtained")
    expect(rows[0]?.from).toBe(0)
    expect(artifacts([{ ...flower, gi_guid: "first" }])[0]?.guid === rows[0]?.guid).toBe(true)
  })
  it("selects the enhanced item ahead of drops and ignores fodder and consumed pieces", () => {
    const changes = [
      { path: ["artifacts", "drop"], before: null, after: { rarity: 5 }, key: null },
      { path: ["artifacts", "fodder"], before: null, after: { rarity: 3 }, key: null },
      { path: ["artifacts", "gone", "level"], before: 4, after: 8, key: null },
      { path: ["artifacts", "four", "level"], before: 4, after: 8, key: null },
      { path: ["artifacts", "five", "level"], before: 4, after: 12, key: null },
    ]
    const rows = artifactChanges({ at: 1, changes })
    expect(rows).toHaveLength(4)
    const bag = ["drop", "fodder", "four", "five"].map((guid, index) => ({
      ...flower,
      guid,
      rarity: [5, 3, 4, 5][index] ?? 5,
    }))
    const items = changedArtifacts(rows, bag)
    expect(items).toHaveLength(3)
    expect(items[0]?.change.guid === "five").toBe(true)
    expect(items[1]?.change.kind).toBe("enhanced")
  })
  it("limits stored overrides to valid keys and weights", () => {
    const settings = readSettings({
      overrides: {
        Kaeya: { sets: ["foo"], weights: { atk_: 120, hp_: 80 }, mains: { sands: "" } },
      },
      team: ["Kaeya", "Kaeya", "bad"],
    })
    expect(settings.team.length).toBe(1)
    expect(Object.keys(settings.overrides.Kaeya?.weights ?? {}).length).toBe(1)
    expect(settings.overrides.Kaeya?.sets.length).toBe(0)
  })
})
