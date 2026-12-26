// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { characters, rotations, sets, weapons } from "ysin/rules"

// The calculator mutates its input while resolving skill levels and refinements.
export const getAvatarData = id => structuredClone(characters[id])
export const getWeaponData = id => structuredClone(weapons[id])
export const getArtifactData = () => sets
export const getSkillCombinationData = id => rotations[id]
export const getSkillCombinationBuffEffectName = () => ""
export const getCustomSkillCombinationByAvatarId = () => null
export const getRecommendedArtifactIdsByAvatarId = () => []
export const getRecommendedWeaponIdsByAvatarId = () => []
export const getDefaultBuildContentByAvatarId = () => null
export const waitForBuildDataRemoteReady = () => {}
export const StorageManager = {}
