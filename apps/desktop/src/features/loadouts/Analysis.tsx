// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { FavoriteMark } from "@/components/loadouts/FavoriteMark"
import { Gear } from "@/components/loadouts/Gear"
import { diff, goTo, percent, statLabel } from "@/components/loadouts/labels"
import { useAnalysis } from "@/components/loadouts/useAnalysis"
import { Panel } from "@/components/Panel"
import type { Artifact } from "@/domain/good"
import { catalog, type Profile } from "@/domain/loadouts/profiles"
import { assessment, candidate, rankCandidate, type Target } from "@/domain/loadouts/radar"
import { favoriteRank } from "@/domain/loadouts/roster"
import { setFactor } from "@/domain/loadouts/score"
import { goodKey, ysinPiece, ysinWeights } from "@/domain/loadouts/ysin"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts

type Props = { piece: Artifact; targets: Target[]; reference?: Target }
export function Analysis({ piece, targets, reference }: Props) {
  const favorites = useLoadoutStore(s => s.settings.favorites)
  const sorted = targets
    .filter(target => target.profile.key !== reference?.profile.key)
    .map(target => candidate(piece, target))
    .sort(
      (a, b) =>
        favoriteRank(a.profile.key, favorites) - favoriteRank(b.profile.key, favorites) ||
        rankCandidate(a, b),
    )
  if (reference) sorted.unshift(candidate(piece, reference))
  const input = ysinPiece(piece)
  const study = useAnalysis(
    catalog && piece.rarity === 5 && sorted.length && (input.complete || input.finalLength)
      ? {
          kind: "rarity",
          piece: input,
          weights: sorted.map(row => ysinWeights(row.profile.weights)),
        }
      : undefined,
  )
  return (
    <Panel>
      <CardHeader title={t.details}>
        <span className="tabular text-[12px] text-muted">
          {reference ? t.compared : t.scope} · {sorted.length}
        </span>
      </CardHeader>
      <Gear piece={piece} />
      {!sorted.length && <EmptyLine>{t.noOwner}</EmptyLine>}
      <div className="flex max-h-[24rem] flex-col gap-3 overflow-y-auto pr-1">
        {sorted.map((row, i) => {
          const { profile } = row
          const character = lookup("characters", profile.key)
          const { current, prediction, verdict } = assessment(row)
          const result = study?.kind === "rarity" ? study.values[i] : undefined
          const rarity = (n: number | null | undefined) =>
            n ? formatNumber(n) : study ? "—" : t.calculating
          return (
            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-separator border-t pt-3"
              key={profile.key}
            >
              <div className="flex w-42 items-center gap-2">
                <GameIcon
                  label={character.name}
                  icon={character.icon}
                  className="size-9 rounded-full bg-surface-secondary"
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-medium text-[13px]">
                    <span className="truncate">{character.name}</span>
                    <FavoriteMark characterKey={profile.key} />
                  </p>
                  {setFactor(piece, profile) < 1 && (
                    <p className="text-[12px] text-muted">{t.offReference}</p>
                  )}
                  <p
                    className={row.suitable ? "text-[12px] text-accent" : "text-[12px] text-muted"}
                  >
                    {t[verdict]}
                  </p>
                </div>
              </div>
              <div className="flex flex-1 flex-wrap gap-x-5 gap-y-1">
                <Metric label={t.now} value={current.toFixed(1)} />
                {row.comparable && <Metric label={t.equippedScore} value={row.base.toFixed(1)} />}
                {row.comparable && prediction && (
                  <Metric label={t.increase} value={diff(row.delta)} />
                )}
                {prediction && !input.complete && (
                  <>
                    <Metric label={t.expected} value={prediction.expected.toFixed(1)} />
                    <Metric label={t.best} value={prediction.best.toFixed(1)} />
                    {row.comparable && (
                      <Metric label={t.chance} value={percent(prediction.chance)} />
                    )}
                  </>
                )}
                {catalog && input.finalLength && (
                  <Metric label={t.seed} value={rarity(result?.seed)} />
                )}
                {catalog && input.complete && (
                  <Metric label={t.final} value={rarity(result?.final)} />
                )}
              </div>
              {input.complete && (
                <Button
                  variant="outline"
                  className="btn-s text-[12px]"
                  onPress={() => goTo("reshape", profile.key, piece)}
                >
                  {t.reroll}
                </Button>
              )}
            </div>
          )
        })}
      </div>
      {study?.kind === "failed" && <p className="text-[12px] text-(--err)">{t.calcFailed}</p>}
      <p className="text-[12px] leading-relaxed text-muted">{t.rarityNote}</p>
    </Panel>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-[12px] text-muted">{label}</span>
      <div className="tabular font-medium text-[14px]">{value}</div>
    </div>
  )
}

export function Reshape({ piece, profile }: { piece: Artifact; profile: Profile }) {
  const input = ysinPiece(piece)
  const valid = !!catalog && input.complete && !!input.finalLength
  const answer = useAnalysis(
    valid ? { kind: "reroll", piece: input, weights: ysinWeights(profile.weights) } : undefined,
  )
  const results = answer?.kind === "reroll" ? answer.values : undefined
  const selected = results?.[0]?.selected
    .map(goodKey)
    .filter(key => key !== undefined)
    .map(statLabel)
  return (
    <Panel>
      <CardHeader title={t.reshape}>
        {selected && <span className="text-[13px] text-accent">{selected.join(" · ")}</span>}
      </CardHeader>
      <Gear piece={piece} profile={profile} />
      {!valid ? (
        <EmptyLine>{catalog ? t.noRecord : t.unavailable}</EmptyLine>
      ) : !answer ? (
        <EmptyLine>{t.calculating}</EmptyLine>
      ) : !results ? (
        <EmptyLine>{t.calcFailed}</EmptyLine>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2">
          {results.map((result, i) => (
            <div key={t.guarantee(i + 2)} className="space-y-2 rounded-xl bg-surface-secondary p-3">
              <h3 className="font-medium text-[13px]">{t.guarantee(i + 2)}</h3>
              {result ? (
                <>
                  <div className="flex gap-6">
                    <Metric label={t.rerollAverage} value={result.expected.toFixed(1)} />
                    <Metric label={t.improve} value={percent(result.chance)} />
                  </div>
                  <Metric label={t.gain} value={diff(result.gain)} />
                </>
              ) : (
                <EmptyLine>{t.calcFailed}</EmptyLine>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-[12px] leading-relaxed text-muted">{t.rerollNote}</p>
    </Panel>
  )
}
