// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// Builds follow the 3.4 Fairy suggestions in zenless_zone_zero at 14bdde6.
// A recommended main stat can fit more than one slot. Roll weights are our
// estimates, independent of the order of the suggested substats.
export type DiscPlan = {
  agent: string
  four: string
  two: string[]
  mains: string[]
  weights: Readonly<Record<string, number>>
}

const crit = { crit_: 1, crit_dmg_: 1, atk_: 0.85, atk: 0.35, pen: 0.3 }
const attack = { ...crit, atk_: 1, crit_: 0.9, crit_dmg_: 0.9 }
const stun = { ...crit, crit_dmg_: 0.7 }
const anomaly = { anomProf: 1, atk_: 0.85, atk: 0.35, pen: 0.3 }
const anomalyAttack = { ...anomaly, atk_: 1, anomProf: 0.9 }
const support = { atk_: 1, atk: 0.55, crit_: 0.3, crit_dmg_: 0.3 }
const hpSupport = { hp_: 1, hp: 0.55 }
const rupture = { crit_: 1, crit_dmg_: 1, hp_: 0.9, hp: 0.35, atk_: 0.25 }
const defense = { def_: 1, atk_: 0.7, def: 0.4, atk: 0.3 }
const guard = { crit_: 1, def_: 0.95, crit_dmg_: 0.9, def: 0.35, pen: 0.3 }
const sunbringer = { crit_: 1, crit_dmg_: 0.7, def_: 0.7, pen: 0.4, def: 0.25 }
const iceAnomaly = { ...crit, anomProf: 0.4 }

function plan(
  agent: number,
  four: number,
  two: [number, number],
  weights: DiscPlan["weights"],
  ...mains: string[]
): DiscPlan {
  return { agent: String(agent), four: String(four), two: two.map(String), weights, mains }
}

export const discPlans = [
  plan(1011, 33200, [31200, 31600], stun, "crit_", "electric_dmg_", "impact_", "atk_"),
  plan(1021, 31000, [32600, 31100], crit, "crit_", "crit_dmg_", "physical_dmg_", "atk_"),
  plan(1031, 33400, [31600, 32300], anomalyAttack, "crit_", "ether_dmg_", "enerRegen_", "atk_"),
  plan(1041, 32200, [32700, 31000], crit, "crit_", "crit_dmg_", "fire_dmg_", "atk_"),
  plan(1051, 33100, [31000, 32700], rupture, "crit_", "crit_dmg_", "hp_", "ice_dmg_"),
  plan(1061, 31400, [31000, 32600], attack, "crit_", "crit_dmg_", "physical_dmg_", "atk_"),
  plan(1071, 33700, [31900, 31200], attack, "impact_", "enerRegen_", "crit_", "atk_"),
  plan(1081, 31400, [31000, 32600], attack, "crit_", "crit_dmg_", "physical_dmg_", "atk_"),
  plan(1091, 32700, [31000, 32500], iceAnomaly, "crit_", "crit_dmg_", "ice_dmg_", "atk_"),
  plan(1101, 33200, [31200, 31000], stun, "crit_", "fire_dmg_", "impact_", "atk_"),
  plan(1111, 33300, [31000, 32700], attack, "crit_", "crit_dmg_", "electric_dmg_", "atk_"),
  plan(1121, 33700, [31900, 31500], defense, "def_", "enerRegen_", "fire_dmg_", "atk_"),
  plan(1131, 33400, [31600, 32500], anomalyAttack, "atk_", "enerRegen_", "anomProf", "anomMas_"),
  plan(1141, 33200, [31200, 31000], stun, "crit_", "ice_dmg_", "impact_", "atk_"),
  plan(1151, 33400, [32800, 31400], support, "atk_", "enerRegen_", "crit_", "fire_dmg_"),
  plan(1161, 33200, [31200, 31000], stun, "impact_", "fire_dmg_", "crit_", "atk_"),
  plan(1171, 31800, [31600, 31300], anomaly, "enerRegen_", "anomProf", "fire_dmg_", "atk_"),
  plan(1181, 31300, [32400, 33000], anomalyAttack, "anomProf", "electric_dmg_", "atk_", "pen_"),
  plan(1191, 33300, [31000, 31100], crit, "crit_", "crit_dmg_", "ice_dmg_", "atk_"),
  plan(1201, 32900, [31000, 32700], crit, "crit_", "crit_dmg_", "electric_dmg_", "atk_"),
  plan(1211, 33400, [31100, 31600], anomalyAttack, "pen_", "enerRegen_", "atk_", "anomProf"),
  plan(1221, 31300, [32400, 31800], anomalyAttack, "anomProf", "electric_dmg_", "anomMas_", "atk_"),
  plan(1241, 34000, [31000, 32700], crit, "crit_", "crit_dmg_", "ether_dmg_", "atk_"),
  plan(1251, 33200, [31200, 31000], stun, "crit_", "electric_dmg_", "impact_", "atk_"),
  plan(1261, 32600, [31300, 33000], anomaly, "anomProf", "physical_dmg_", "anomMas_", "atk_"),
  plan(
    1271,
    33700,
    [31900, 31600],
    anomalyAttack,
    "enerRegen_",
    "atk_",
    "electric_dmg_",
    "anomProf",
  ),
  plan(1281, 32600, [31300, 33000], anomalyAttack, "anomProf", "anomMas_", "physical_dmg_", "atk_"),
  plan(1291, 31400, [31000, 32700], crit, "crit_", "crit_dmg_", "ice_dmg_", "atk_"),
  plan(1301, 32900, [31600, 31000], crit, "crit_dmg_", "crit_", "enerRegen_", "atk_"),
  plan(1311, 32800, [33400, 31600], support, "enerRegen_", "atk_", "ether_dmg_", "crit_"),
  plan(1321, 31000, [32700, 32800], crit, "crit_", "crit_dmg_", "fire_dmg_", "atk_"),
  plan(1331, 33000, [31300, 31600], anomaly, "anomProf", "ether_dmg_", "anomMas_", "atk_"),
  plan(1341, 33700, [33100, 31600], hpSupport, "hp_", "enerRegen_", "crit_dmg_", "atk_"),
  plan(1351, 33200, [31000, 31200], stun, "crit_", "physical_dmg_", "impact_", "atk_"),
  plan(1361, 33200, [31000, 31200], stun, "crit_", "electric_dmg_", "impact_", "atk_"),
  plan(1371, 33100, [31000, 32700], rupture, "crit_", "crit_dmg_", "ether_dmg_", "hp_"),
  plan(1381, 32900, [31000, 32400], crit, "crit_dmg_", "crit_", "electric_dmg_", "atk_"),
  plan(1391, 33200, [31000, 31200], stun, "crit_", "atk_", "enerRegen_", "impact_"),
  plan(1401, 32600, [31300, 33000], anomalyAttack, "anomProf", "physical_dmg_", "anomMas_", "atk_"),
  plan(1411, 33400, [33000, 31600], anomalyAttack, "anomMas_", "atk_", "enerRegen_", "anomProf"),
  plan(1421, 33700, [31400, 32800], support, "atk_", "enerRegen_", "crit_", "crit_dmg_"),
  plan(1431, 33500, [32700, 31000], crit, "crit_dmg_", "physical_dmg_", "atk_", "crit_"),
  plan(1441, 33100, [31000, 32700], rupture, "crit_", "crit_dmg_", "fire_dmg_", "hp_"),
  plan(1451, 33400, [33100, 31600], hpSupport, "hp_", "enerRegen_", "crit_", "atk_"),
  plan(1461, 33300, [31000, 31400], crit, "crit_", "crit_dmg_", "electric_dmg_", "atk_"),
  plan(1471, 33100, [31000, 32700], rupture, "crit_", "crit_dmg_", "fire_dmg_", "hp_"),
  plan(1481, 33200, [31000, 31200], crit, "crit_", "enerRegen_", "impact_", "physical_dmg_"),
  plan(1491, 33400, [31600, 32800], support, "enerRegen_", "atk_", "physical_dmg_", "crit_"),
  plan(1501, 33600, [33000, 31300], anomaly, "anomProf", "anomMas_", "ether_dmg_", "atk_"),
  plan(1511, 33600, [33000, 33200], anomaly, "anomMas_", "anomProf", "ether_dmg_", "atk_"),
  plan(1521, 33300, [33400, 31600], crit, "crit_", "enerRegen_", "atk_", "electric_dmg_"),
  plan(1531, 33100, [32700, 31000], rupture, "crit_", "crit_dmg_", "physical_dmg_", "hp_"),
  plan(1541, 33800, [33000, 31300], anomaly, "anomMas_", "anomProf", "ice_dmg_", "atk_"),
  plan(1551, 34000, [31000, 32700], crit, "crit_", "crit_dmg_", "ether_dmg_", "atk_"),
  plan(1561, 33900, [31600, 33400], anomaly, "enerRegen_", "anomProf", "wind_dmg_", "atk_"),
  plan(1571, 33200, [31000, 31200], crit, "crit_", "enerRegen_", "fire_dmg_", "atk_"),
  plan(1581, 34100, [31300, 31800], anomalyAttack, "anomProf", "atk_", "enerRegen_", "crit_"),
  plan(1591, 33300, [31100, 31400], crit, "crit_dmg_", "pen_", "crit_", "atk_"),
  plan(1601, 34300, [31000, 34200], sunbringer, "crit_", "fire_dmg_", "def_", "crit_dmg_"),
  plan(1611, 34200, [31000, 31100], guard, "crit_", "pen_", "electric_dmg_", "def_"),
  plan(1621, 31600, [33400, 31000], crit, "crit_", "enerRegen_", "pen_", "wind_dmg_"),
  plan(1631, 33300, [31100, 32700], crit, "crit_", "crit_dmg_", "pen_", "atk_"),
  plan(1641, 31300, [33000, 31800], anomaly, "anomProf", "fire_dmg_", "anomMas_", "atk_"),
  plan(1651, 31300, [33400, 31800], anomaly, "anomProf", "enerRegen_", "electric_dmg_", "atk_"),
  plan(1661, 33700, [33100, 31600], hpSupport, "hp_", "enerRegen_", "ether_dmg_", "crit_"),
]
