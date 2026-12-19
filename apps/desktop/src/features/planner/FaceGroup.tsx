// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { UNKNOWN_ICON } from "@/domain/customCharacter"
import { characterData, weaponData } from "@/domain/names"
import type { Goal } from "@/domain/plan"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

const t = text.planner

/** One icon of a FaceGroup: `label` names it, and its first character stands in without an icon. */
export type Face = {
  /** Tells it apart in its group: a goal's id, a monster's name. */
  key: string
  icon?: string
  label: string
  /** The box's background, as a rarity's. */
  tone?: string
  placeholder?: string
}

/** A goal's icon: a custom goal has the game's question mark. */
export function goalFace(goal: Goal): Face {
  if (goal.kind === "custom" || goal.kind === "customWeapon") {
    return {
      key: goal.id,
      icon: UNKNOWN_ICON,
      label: goal.name,
      tone: iconTone(goal.rarity),
      placeholder: "?",
    }
  }
  const data = goal.kind === "weapon" ? weaponData(goal.key) : characterData(goal.key)
  return { key: goal.id, icon: data.icon, label: data.name, tone: iconTone(data.rarity) }
}

type Props = {
  label: string
  faces: readonly Face[]
  /** How many icons show before the rest are only counted. */
  max: number
}

/** `label` then the faces' icons overlapping in a row, as an avatar group, and "+N" for the rest. */
export function FaceGroup({ label, faces, max }: Props) {
  const shown = faces.slice(0, max)
  const rest = faces.length - shown.length
  return (
    <span className="flex items-center gap-2">
      <span className="flex-none text-muted">{label}</span>
      <span className="flex items-center">
        {shown.map(face => (
          <GameIcon
            key={face.key}
            icon={face.icon}
            label={face.label}
            placeholder={face.placeholder}
            className={cn(
              "-ml-1.5 size-7 rounded-[6px] text-[11px] ring-2 ring-(--overlay) first:ml-0",
              face.tone ?? "border border-border bg-(--overlay)",
            )}
          />
        ))}
        {rest > 0 && (
          <span className="-ml-1.5 flex h-7 min-w-7 flex-none items-center justify-center rounded-[6px] border border-border bg-(--overlay) px-1.5 font-semibold text-[11px] text-muted tabular ring-2 ring-(--overlay)">
            {t.moreFaces(rest)}
          </span>
        )}
      </span>
    </span>
  )
}
