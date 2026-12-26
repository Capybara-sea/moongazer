// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { calculate } from "ysin/calculate"
import { getToolScoreProbByArtifact } from "ysin/gradePoint6"
import { getArtifactRarity7WithOuterCorrection } from "ysin/gradePoint7"
import {
  calculateArtifactRawScore,
  convertToWeightFingerprint,
  generateGlobalDist,
  getInitialComboDist,
  getMainStatProbability,
  getRarity,
  getTotalRarity,
  rawScoreToDisplayPoint,
} from "ysin/gradepoint2"
import { characters, rotations, sets, weapons } from "ysin/rules"
import { buildSkillDamageSummary } from "ysin/skillDamageSummary"
import { rotationModel } from "./odette.mjs"

export function score(piece, weights) {
  return rawScoreToDisplayPoint(calculateArtifactRawScore(piece, weights))
}

export function rarity(piece, weights) {
  const result = getArtifactRarity7WithOuterCorrection(piece, weights)
  return result.ok && result.mainStatProb > 0 ? result.strength : null
}

export function finalRarity(piece, weights) {
  const result = getRarity(piece, weights)
  return Number.isFinite(result.strength) ? result.strength : null
}

// The same final-score distribution as getRarity. Share the expensive
// convolutions across characters with identical four substat weights.
export function rarityTables() {
  const combos = new Map()
  const distributions = new Map()
  return (piece, weights) => {
    const main = piece.mainStat.type
    const probability = getMainStatProbability(piece.pos, main)
    if (!probability) return
    if (!combos.has(main)) combos.set(main, getInitialComboDist(main))
    const groups = convertToWeightFingerprint(combos.get(main), weights)
    const mass = new Map()
    for (const [group, weight] of groups) {
      if (!distributions.has(group))
        distributions.set(group, generateGlobalDist(new Map([[group, 1]])))
      for (const [raw, p] of distributions.get(group))
        mass.set(raw, (mass.get(raw) ?? 0) + p * weight)
    }
    let tail = 0
    return [...mass.keys()]
      .sort((a, b) => b - a)
      .map(raw => {
        tail += mass.get(raw)
        return {
          score: rawScoreToDisplayPoint(raw),
          draws: raw > 0 ? 10 / (tail * probability) : 10,
        }
      })
      .reverse()
  }
}

function totalRarity(pieces, weights) {
  if (pieces.length !== 5 || new Set(pieces.map(p => p.pos)).size !== 5) return null
  const { strength } = getTotalRarity(pieces, weights)
  return Number.isFinite(strength) && strength > 0 ? strength : null
}

export function buildRarity(pieces, weights) {
  if (pieces.some(p => !p.complete) || !Object.values(weights).some(w => w > 0)) return null
  return totalRarity(pieces, weights)
}

// Ysin's showcase measures the rolls present now, even before +20. Its
// five-piece estimate solves for the expected best total across all five slots.
export function farmingRarity(pieces, weights) {
  const weighted = Object.values(weights).some(w => w > 0)
  return {
    slots: pieces.map(p => (weighted && p ? finalRarity(p, weights) : null)),
    total: weighted && pieces.every(Boolean) ? totalRarity(pieces, weights) : null,
  }
}

export function reroll(piece, weights, guarantee) {
  const dist = getToolScoreProbByArtifact(piece, weights, guarantee, {
    rerollTailTier: true,
    normalize: true,
  })
  if (!dist.ok) return null
  const base = calculateArtifactRawScore(piece, weights)
  let expected = 0
  let chance = 0
  let gain = 0
  for (const { rawScore, prob } of dist.scoreProbEntries) {
    expected += rawScore * prob
    if (rawScore > base) {
      chance += prob
      gain += (rawScore - base) * prob
    }
  }
  return {
    expected: rawScoreToDisplayPoint(expected),
    chance,
    gain: rawScoreToDisplayPoint(gain),
    selected: dist.meta.selectedNames,
  }
}

function panel(avatar, weapon, build) {
  const buffs = build.buffs ?? {}
  const allDamage = (buffs.allDmg ?? 0) / 100
  const stats = {
    HP: 0,
    HP_PERCENT: 0,
    ATTACK: buffs.atk ?? 0,
    ATTACK_PERCENT: (buffs.atk_ ?? 0) / 100,
    DEFENSE: 0,
    DEFENSE_PERCENT: 0,
    CRITICAL: avatar.CritRate + (buffs.critRate_ ?? 0) / 100,
    CRITICAL_HURT: avatar.CritDMG + (buffs.critDMG_ ?? 0) / 100,
    // Ysin's conversions and damage panel both expect total Energy Recharge.
    CHARGE_EFFICIENCY: 1 + (buffs.enerRech_ ?? 0) / 100,
    ELEMENT_MASTERY: (avatar.ElementalMastery || 0) + (buffs.eleMas ?? 0),
    HEAL_ADD: 0,
    PHYSICAL_ADD_HURT: allDamage,
    FIRE_ADD_HURT: allDamage,
    WATER_ADD_HURT: allDamage,
    ELEC_ADD_HURT: allDamage,
    WIND_ADD_HURT: allDamage,
    ROCK_ADD_HURT: allDamage,
    ICE_ADD_HURT: allDamage + (buffs.cryo_dmg_ ?? 0) / 100,
    GRASS_ADD_HURT: allDamage,
    // Odette's stellar hits use the reaction zone and ignore elemental DMG.
    reaction_dmg_bonus: (buffs.stellarDmg ?? 0) / 100,
    LEVEL: build.level,
    CHARACTER_LEVEL: build.level,
  }
  function add(prop, value) {
    // Some weapon tables spell their secondary stat as FightPropCriticalHurt.
    const key = prop
      .replace(/([a-z])([A-Z])/g, "$1_$2")
      .toUpperCase()
      .replace(/^FIGHT_PROP_/, "")
    if (Object.hasOwn(stats, key)) stats[key] += Number(value) || 0
  }
  const ascension = avatar.StatsModifier.Ascension[build.ascension - 1] ?? {}
  for (const [prop, value] of Object.entries(ascension)) add(prop, value)
  for (const [prop, curve] of Object.entries(weapon.StatsModifier)) {
    if (prop !== "ATK") add(prop, curve.Base * curve.Levels[build.weapon.level])
  }
  for (const { type, value } of Object.values(build.artifactData.mainStats)) add(type, value)
  for (const [prop, value] of Object.entries(build.artifactData.totalSubStats)) {
    const flat = [
      "FIGHT_PROP_HP",
      "FIGHT_PROP_ATTACK",
      "FIGHT_PROP_DEFENSE",
      "FIGHT_PROP_ELEMENT_MASTERY",
    ]
    add(prop, flat.includes(prop) ? value : value / 100)
  }
  return stats
}

async function details(build) {
  const id = build.avatarId
  const avatar = characters[id]
  const weapon = weapons[build.weapon.itemId]
  if (!avatar || !weapon) return null
  const talentLevels = {}
  const { auto, skill, burst } = build.talent
  for (const [index, entry] of avatar.Skills.entries()) {
    talentLevels[entry.Id] = index === 0 ? auto : index === 1 ? skill : burst
  }
  const result = await calculate(
    id,
    {},
    {
      buildOverride: {
        ...build,
        talentLevels,
        stats: panel(avatar, weapon, build),
        inherentProudSkillList: [],
        __buildSource: "preset",
        __panelStatsPreApplied: false,
        __passiveEffectsPreApplied: false,
      },
      silent: true,
      skipDefaultBuildComparison: true,
      skipBuildDataRemoteReady: true,
    },
  )
  const options = {
    avatarId: id,
    rawDamageList: result.damageList,
    rawEffectList: result.effectList,
    constellation: build.constellation,
  }
  // panelStats.er is rounded to one decimal. Use the final unrounded panel
  // for Odette's minimum, including the weapon and the active set bonuses.
  const rawRecharge = result.effectList.find(e => e.statTag === "lunar_phase_dmg_bonus")
    ?.__sourceStats?.CHARGE_EFFICIENCY
  const recharge = Number.isFinite(rawRecharge) ? rawRecharge * 100 : result.panelStats.er
  // A preset can require a constellation that is not active. Only automatic
  // selection may try another rotation, and the caller sees which one ran.
  const choices = build.rotation
    ? [build.rotation]
    : [undefined, ...Object.keys(rotations[id] ?? {})]
  let first
  for (const presetId of choices) {
    if (presetId && presetId === first) continue
    const summary = await buildSkillDamageSummary({ ...options, presetId })
    if (!summary.hasPreset || (presetId && summary.presetId !== presetId)) continue
    first ??= summary.presetId
    const expected = summary.list.reduce(
      (sum, item) => sum + (Number(item.totalExpectedDamage) || 0),
      0,
    )
    if (Number.isFinite(expected) && expected > 0)
      return {
        expected,
        recharge,
        attack: result.panelStats.atk,
        rotation: summary.presetId,
        list: summary.list,
        effects: result.effectList,
      }
  }
  return null
}

export async function evaluate(build) {
  const answer = await details(build)
  if (!answer) return null
  const { expected, attack, recharge, rotation } = answer
  return { expected, attack, recharge, rotation }
}

export async function odetteModel(base, activeSetIds) {
  if (base.avatarId !== "10000150") return null
  if (activeSetIds.some(id => !sets[id.slice(1, 6)]?.[id]?.logic)) return null
  const weapon = weapons[base.weapon.itemId]?.logic
  // A weapon that converts other attributes or adds a hit needs its own bound.
  if (!weapon || weapon.skills?.length || weapon.effects?.some(e => e.type === "Convert"))
    return null
  const artifactData = { activeSetIds, mainStats: {}, totalSubStats: {} }
  const result = await details({ ...base, artifactData })
  return result && rotationModel(result)
}

export async function damage(build) {
  return (await evaluate(build))?.expected ?? null
}
