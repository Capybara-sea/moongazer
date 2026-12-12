// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { UpgradeTarget } from "@/domain/today"
import { text } from "@/i18n"
import { stageLabel } from "./GoalCard"

const p = text.planner
const u = text.upgrade

/** A step as the upgrade panel names it, its levels as the card writes them: ascend 80 to 80★. */
export function targetText(target: UpgradeTarget, caps: readonly number[]) {
  switch (target.kind) {
    case "ascend":
      return u.ascend(stageLabel(target.from, caps), stageLabel(target.to, caps))
    case "level":
      return u.level(stageLabel(target.from, caps), stageLabel(target.to, caps))
    case "talent":
      return p.talentTitle(p.talents[target.talent], target.from, target.to)
  }
}
