// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// Compile the fixed parts of Ysin's damage breakdown once per active set pattern.
// Only the six artifact inputs below vary in the supported solo rotations. All
// terms are nondecreasing on their nonnegative domain, including at the caps.
function conversion(effect) {
  if (!effect) return () => 0
  const info = effect.resolvedInfo
  if (
    !info ||
    info.convertThreshold !== null ||
    info.convertMinValue !== 0 ||
    !(info.convertMaxValue > 0) ||
    !(info.convertRatio >= 0) ||
    effect.uptimeRatio !== 1 ||
    effect.stackScaled
  )
    return null
  return delta =>
    Math.min(info.convertMaxValue, (info.convertSourceValue + delta) * info.convertRatio)
}

function mastery(em) {
  return (6 * em) / (em + 2000)
}

export function rotationModel({ effects, list, expected, rotation, recharge }) {
  const conversions = new Map()
  for (const e of effects) {
    if (!e.enabled || e.type !== "Convert") continue
    const source = e.resolvedInfo?.convertSource
    // No healing record is supplied in solo mode.
    if (source === "heal_recorded" && e.resolvedValue === 0) continue
    if (
      source === "atk" &&
      ["ratioMultiplierCorrectionBonus", "lunar_phase_dmg_bonus"].includes(e.statTag)
    ) {
      conversions.set(e.statTag, e)
    } else if (
      source === "er" &&
      e.statTag === "all_dmg_bonus" &&
      e.condition?.join() === "burst"
    ) {
      conversions.set("burst", e)
    } else return null
  }
  const lunar = conversions.get("lunar_phase_dmg_bonus")
  const baseAttack = lunar?.__sourceStats?.BASE_ATTACK
  const phase = conversion(lunar)
  const correction = conversion(conversions.get("ratioMultiplierCorrectionBonus"))
  const burst = conversion(conversions.get("burst"))
  if (!(baseAttack > 0) || !phase || !correction || !burst) return null

  const terms = []
  for (const item of list) {
    const detail = item.damageBreakdown
    const z = detail?.zones
    const stellar = ["StellarConduct", "StellarSwirl"].includes(detail?.reaction)
    if (
      !z ||
      item.skillElement !== "Cryo" ||
      z.ratio.baseStat !== "atk" ||
      (!stellar && detail.reaction !== "None") ||
      detail.limitedTriggerEffects?.length ||
      z.featherFlat !== 0 ||
      z.hymnFlat !== 0 ||
      z.ratio.ratioAdditiveCorrectionZone !== 0 ||
      z.ratio.scalingTerms.length !== 1 ||
      z.useTransformativeFormula ||
      z.useReactionCritZone
    )
      return null
    const usesBurst = !stellar && item.skillTag === "burst"
    const multiplier =
      item.skillCount *
      z.ratio.ratio *
      z.reactionCoeff *
      z.elevator *
      z.defense.defenseZone *
      z.resistance.resistanceZone
    const attack = z.ratio.baseStatValue
    const rate = z.crit.critRate
    const damage = z.crit.critDamage
    const em = z.mastery.elementalMastery
    const bonus = stellar
      ? z.mastery.masteryZone - mastery(em)
      : z.damageBonus - (usesBurst ? burst(0) : 0)
    if (![multiplier, attack, rate, damage, em, bonus].every(x => x >= 0 && Number.isFinite(x)))
      return null
    terms.push({ multiplier, attack, rate, damage, em, bonus, stellar, usesBurst })
  }
  function value(atk, cr, cd, em, ice, er) {
    const star = (1 + correction(atk)) * (1 + phase(atk))
    const burstBonus = burst(er)
    let total = 0
    for (const term of terms) {
      const crit = 1 + Math.min(1, term.rate + cr) * (term.damage + cd)
      const factor = term.stellar
        ? star * (term.bonus + mastery(term.em + em))
        : term.bonus + ice + (term.usesBurst ? burstBonus : 0)
      total += term.multiplier * (term.attack + atk) * crit * factor
    }
    return total
  }
  const baseline = value(0, 0, 0, 0, 0, 0)
  if (!Number.isFinite(baseline) || Math.abs(baseline - expected) > expected * 1e-10) return null
  return { baseAttack, recharge, rotation, value }
}
