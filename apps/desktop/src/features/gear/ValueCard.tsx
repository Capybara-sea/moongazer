// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ArtifactScore } from "@/components/ArtifactScore"
import { ArtifactSubstats } from "@/components/ArtifactSubstats"
import { CARD_CLICK } from "@/components/Panel"
import { ScoreBullet } from "@/components/ScoreBullet"
import { ScoreChange } from "@/components/ScoreChange"
import { Tag, tagClass } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { statShort } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { Face, PieceIcon } from "./Face"
import type { Fit, RankedRow, ValuedWearer } from "./values"

const t = text.gear.value

type Props = { ranked: RankedRow; selected: boolean; onSelect: (id: number) => void }

/**
 * One artifact by its value: the value and its grade, the substats, and the characters it is
 * worth the most to, each as a bar against the piece that character wears. The card as a whole
 * shows its value to every character beside the list.
 */
export function ValueCard({ ranked, selected, onSelect }: Props) {
  const { row, value, best } = ranked
  const { artifact, setName, upgrades } = row
  const { slotKey, mainStatKey, level } = artifact
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(row.id)}
      // Cards out of view skip layout and paint, as the artifact list's.
      className={cn(
        "glass flex min-w-0 flex-col gap-2 rounded-[16px] border border-border bg-surface p-3 [contain-intrinsic-size:auto_250px] [content-visibility:auto]",
        CARD_CLICK,
        selected && "border-accent hover:border-accent",
      )}
    >
      <span className="flex w-full items-center gap-3">
        <PieceIcon artifact={artifact} className="size-11 text-[16px]" />
        <span className="flex min-w-0 flex-1 flex-col">
          <Tip
            whenCut
            content={setName}
            className="truncate font-semibold text-[14px] leading-[1.4]"
          >
            {setName}
          </Tip>
          <span className="truncate text-[12px] text-muted">
            {text.game.slots[slotKey]} · {statShort(mainStatKey)} · {text.artifacts.level(level)}
          </span>
        </span>
        <span className="flex flex-none flex-col items-end">
          <ArtifactScore score={value} className="text-[16px]" />
          {upgrades > 0 && <span className="text-[11px] text-muted">{text.gear.expected}</span>}
        </span>
      </span>
      <ArtifactSubstats artifact={artifact} short />
      <span className="flex w-full flex-col gap-1.5 border-(--separator) border-t pt-2 text-[12px]">
        {best.map(fit => (
          <FitRow key={fit.wearer.character.key} fit={fit} artifact={artifact} />
        ))}
      </span>
    </button>
  )
}

/** A character's name with a tag when the piece is of a set its builds wear. */
export function WearerName({ wearer, setKey }: { wearer: ValuedWearer; setKey: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <Tip whenCut content={wearer.name} className="min-w-0 truncate">
        {wearer.name}
      </Tip>
      {wearer.sets.has(setKey) && (
        <Tip content={t.inSetTip} className={tagClass({ tone: "accent" })}>
          {t.inSet}
        </Tip>
      )}
    </span>
  )
}

function FitRow({ fit: { wearer, score }, artifact }: { fit: Fit; artifact: Artifact }) {
  const wearing = artifact.location === wearer.wielder
  const worn = wearing ? undefined : wearer.worn[artifact.slotKey]
  return (
    <span className="grid w-full grid-cols-[auto_minmax(0,1fr)_56px_auto_44px] items-center gap-2">
      <Face characterKey={wearer.character.key} className="size-6 text-[10px]" />
      <WearerName wearer={wearer} setKey={artifact.setKey} />
      <ScoreBullet score={score} mark={worn} className="h-1.5" />
      <span className="tabular font-semibold">{score.toFixed(1)}</span>
      <span className="flex justify-end">
        {wearing ? (
          <Tag>{text.gear.wearing}</Tag>
        ) : (
          worn !== undefined && <ScoreChange by={score - worn} />
        )}
      </span>
    </span>
  )
}
