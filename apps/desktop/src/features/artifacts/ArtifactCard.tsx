// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Lock, Star } from "lucide-react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { SetEffectTooltip } from "@/components/SetEffectTooltip"
import { Tip } from "@/components/Tip"
import { artifactIcon, formatStat, mainStatValue, statName } from "@/domain/builds"
import type { Artifact, Substat } from "@/domain/good"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import type { ArtifactRow } from "./order"

const t = text.artifacts

/**
 * One artifact, as in the design. Plain markup but for the set's tooltip,
 * which is a span until it opens: a page can hold a great many.
 */
export function ArtifactCard({ row }: { row: ArtifactRow }) {
  const { artifact, setName, wielder } = row
  const { slotKey, level, rarity, totalRolls } = artifact
  return (
    // Cards out of view skip layout and paint: with every card loaded, showing
    // the page again took close to a second without it.
    <article className="glass flex min-w-0 flex-col gap-2.5 rounded-[14px] border border-border bg-surface p-3.5 [contain-intrinsic-size:auto_260px] [content-visibility:auto]">
      <div className="flex items-center gap-3">
        {/* Hidden: the set and slot names next to it say the same. */}
        <span aria-hidden className="contents">
          <SetEffectTooltip setKey={artifact.setKey}>
            <GameIcon
              icon={artifactIcon(artifact.setKey, slotKey)}
              label={setName}
              className={cn("size-11 rounded-[10px] text-[18px]", iconTone(rarity))}
            />
          </SetEffectTooltip>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-[14px] leading-[1.4]">{setName}</h2>
          <div className="text-[12px] text-muted">{text.game.slots[slotKey]}</div>
        </div>
        <div className="flex flex-none items-center gap-1.5">
          {artifact.astralMark && (
            <Tip content={t.astralMark} className="flex text-(--gold-fg)">
              <Star
                role="img"
                aria-label={t.astralMark}
                fill="currentColor"
                className="size-[15px]"
              />
            </Tip>
          )}
          {artifact.lock && (
            <Tip content={t.locked} className="flex text-muted">
              <Lock role="img" aria-label={t.locked} className="size-[15px]" />
            </Tip>
          )}
          <span className="tabular rounded-[6px] bg-surface-secondary px-2 py-0.5 font-semibold text-[12px]">
            {t.level(level)}
          </span>
        </div>
      </div>
      <ArtifactStats artifact={artifact} />
      <div className="flex items-center justify-between gap-2 border-(--separator) border-t pt-2.5 text-[12px] text-muted">
        <span className={cn("min-w-0 truncate", wielder && "text-foreground")}>
          {wielder ? t.wielder(wielder) : t.unequipped}
        </span>
        <span className="flex flex-none items-center gap-1.5">
          {artifact.elixirCrafted && (
            <span className="rounded-[6px] bg-(--accent-soft) px-1.5 py-px text-(--accent-text)">
              {t.elixir}
            </span>
          )}
          {totalRolls !== undefined && <span className="tabular">{t.rolls(totalRolls)}</span>}
        </span>
      </div>
    </article>
  )
}

export function ArtifactStats({ artifact, previous }: { artifact: Artifact; previous?: Artifact }) {
  const { mainStatKey, rarity, level } = artifact
  const main = mainStatValue(rarity, mainStatKey, level)
  const oldMain =
    previous?.mainStatKey === mainStatKey
      ? mainStatValue(previous.rarity, mainStatKey, previous.level)
      : undefined
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-muted">
          {main !== undefined && oldMain !== undefined && (
            <StatGain name={mainStatKey} gain={main - oldMain} />
          )}
          {statName(mainStatKey)}
        </span>
        <span className="tabular font-semibold text-[20px]">
          {main === undefined ? text.number.missing : formatStat(mainStatKey, main)}
        </span>
      </div>
      <ul className="grid gap-1 text-[13px]">
        {artifact.substats.map(substat => (
          <SubstatRow
            key={substat.key}
            substat={substat}
            gain={
              previous &&
              substat.value -
                (previous.substats.find(stat => stat.key === substat.key)?.value ??
                  previous.unactivatedSubstats.find(stat => stat.key === substat.key)?.value ??
                  0)
            }
          />
        ))}
        {artifact.unactivatedSubstats.map(substat => (
          <SubstatRow key={`pending-${substat.key}`} substat={substat} pending />
        ))}
      </ul>
    </>
  )
}

function StatGain({ name, gain }: { name: string; gain: number }) {
  return gain > 0.0001 ? (
    <span className="mr-1.5 whitespace-nowrap text-[11px] tabular-nums text-(--ok)">
      +{formatStat(name, gain)}
    </span>
  ) : null
}

function SubstatRow({
  substat,
  pending,
  gain,
}: {
  substat: Substat
  pending?: boolean
  gain?: number
}) {
  const name = statName(substat.key)
  return (
    <li className={cn("flex justify-between gap-2", pending && "text-muted")}>
      <span>{pending ? `${name}${t.pending}` : name}</span>
      <span className="flex shrink-0 items-baseline whitespace-nowrap tabular-nums">
        {gain !== undefined && <StatGain name={substat.key} gain={gain} />}
        {formatStat(substat.key, substat.value)}
      </span>
    </li>
  )
}
