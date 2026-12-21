// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ArtifactScore } from "@/components/ArtifactScore"
import { ArtifactSubstats } from "@/components/ArtifactSubstats"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tip } from "@/components/Tip"
import { artifactIcon, formatStat, mainStatValue, statShort } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { characterData, lookup } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

/** A character's round icon. */
export function Face({ characterKey, className }: { characterKey: string; className?: string }) {
  const { name, icon } = characterData(characterKey)
  return (
    <span aria-hidden className="contents">
      <GameIcon
        icon={icon}
        label={name}
        className={cn(
          "flex-none rounded-full border border-border bg-surface-secondary",
          className,
        )}
      />
    </span>
  )
}

/** An artifact's icon on its rarity's color. */
export function PieceIcon({ artifact, className }: { artifact: Artifact; className?: string }) {
  const { setKey, slotKey, rarity } = artifact
  return (
    <span aria-hidden className="contents">
      <GameIcon
        icon={artifactIcon(setKey, slotKey)}
        label={lookup("artifactSets", setKey).name}
        className={cn("flex-none rounded-[12px] text-[16px]", iconTone(rarity), className)}
      />
    </span>
  )
}

/** An artifact on one line: its icon, set, slot and main stat, then its score. */
export function PieceLine({ artifact, score }: { artifact: Artifact; score: number }) {
  const { setKey, slotKey, mainStatKey } = artifact
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PieceIcon artifact={artifact} className="size-8 rounded-[8px] text-[12px]" />
      <span className="min-w-0 flex-1 truncate text-[13px]">
        {lookup("artifactSets", setKey).name}
        <span className="text-muted">
          {" "}
          · {text.game.slots[slotKey]} · {statShort(mainStatKey)}
        </span>
      </span>
      <ArtifactScore score={score} className="text-[13px]" />
    </div>
  )
}

type PieceProps = {
  artifact: Artifact
  score: number
  /** Whether the score is what levelling is expected to give. */
  expected?: boolean
  /** What stands after the score: how it compares with another piece. */
  children?: React.ReactNode
  /** A line under the substats: where the piece is now, or where it goes. */
  note?: React.ReactNode
}

/** An artifact in full: its set, slot, main stat and level, its score, and its substats. */
export function Piece({ artifact, score, expected, children, note }: PieceProps) {
  const { setKey, slotKey, mainStatKey, rarity, level } = artifact
  const main = mainStatValue(rarity, mainStatKey, level)
  const setName = lookup("artifactSets", setKey).name
  return (
    <div className="flex min-w-0 items-start gap-3">
      <PieceIcon artifact={artifact} className="size-11" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <Tip
            whenCut
            content={setName}
            className="min-w-0 flex-1 truncate font-semibold text-[13px]"
          >
            {setName}
          </Tip>
          {expected && (
            <span className="flex-none text-[12px] text-muted">{text.gear.expected}</span>
          )}
          <ArtifactScore score={score} className="text-[16px]" />
          {children}
        </div>
        <span className="truncate text-[12px] text-muted">
          {text.game.slots[slotKey]} · {statShort(mainStatKey, main !== undefined)}
          {main !== undefined && ` ${formatStat(mainStatKey, main)}`} ·{" "}
          {text.artifacts.level(level)}
        </span>
        <ArtifactSubstats artifact={artifact} short />
        {note && <span className="truncate text-[12px] text-muted">{note}</span>}
      </div>
    </div>
  )
}
