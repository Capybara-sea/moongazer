// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { searchDamage } from "./damageSearch"
import { searchOdette } from "./odetteSearch"
import type { Analysis, Engine, Study } from "./ysin"

const engines = import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs")
const load = Object.values(engines)[0]

async function analyze(study: Study, report: (result: Analysis) => void): Promise<Analysis> {
  if (!load) return { kind: "failed" }
  const engine = await load()
  if (study.kind === "salvage") {
    const { discardRadar } = await import("./discard")
    return { kind: "salvage", report: discardRadar(study.data, engine.rarityTables()) }
  }
  if (study.kind === "farming")
    return { kind: "farming", ...engine.farmingRarity(study.pieces, study.weights) }
  if (study.kind === "buildRarity")
    return {
      kind: "buildRarity",
      values: study.groups.map(pieces => engine.buildRarity(pieces, study.weights)),
    }
  if (study.kind === "odette") {
    const result = await searchOdette(study, engine)
    return result ? { kind: "odette", ...result } : { kind: "failed" }
  }
  if (study.kind === "search") {
    const answer = await searchDamage(study, engine.evaluate, result =>
      report({ kind: "search", ...result }),
    )
    return { kind: "search", ...answer }
  }
  if (study.kind === "damage") {
    const values = []
    let rotation: string | undefined
    for (const build of study.builds) {
      const answer = await engine.evaluate({ ...build, rotation: rotation ?? build.rotation })
      rotation ??= answer?.rotation
      values.push(answer)
    }
    return { kind: "damage", values, rotation }
  }
  const { piece } = study
  if (study.kind === "reroll") {
    if (!piece.complete || piece.appendPropIdList.length !== piece.finalLength)
      return { kind: "failed" }
    return { kind: "reroll", values: [2, 3, 4].map(n => engine.reroll(piece, study.weights, n)) }
  }
  // GradePoint7 uses the first four rolls and the final roll count only.
  const head = { ...piece, appendPropIdList: piece.appendPropIdList.slice(0, 4) }
  if (piece.finalLength) head.appendPropIdList.length = piece.finalLength
  // Several characters use the same weights. Keep this cache local to the piece.
  const byWeights = new Map<string, { seed: number | null; final: number | null }>()
  return {
    kind: "rarity",
    values: study.weights.map(weights => {
      const key = JSON.stringify(weights, Object.keys(weights).sort())
      const known = byWeights.get(key)
      if (known) return known
      const value = {
        seed: piece.finalLength ? engine.rarity({ ...head }, weights) : null,
        final: piece.complete ? engine.finalRarity({ ...piece }, weights) : null,
      }
      byWeights.set(key, value)
      return value
    }),
  }
}

self.onmessage = async (event: MessageEvent<{ id: number; study: Study }>) => {
  const { id, study } = event.data
  const report = (result: Analysis) => self.postMessage({ id, result })
  try {
    report(await analyze(study, report))
  } catch {
    report({ kind: "failed" })
  }
}
