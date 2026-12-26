// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ArrowRight } from "lucide-react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import type { Artifact, Character } from "@/domain/good"
import type { OdetteFilters } from "@/domain/loadouts/odetteFilters"
import { canUse, equipped, fitsSet } from "@/domain/loadouts/optimize"
import { catalog, MAIN_KEYS, matchesMain, type Profile } from "@/domain/loadouts/profiles"
import { totalScore } from "@/domain/loadouts/score"
import { damageInput, ysinPiece, ysinWeights } from "@/domain/loadouts/ysin"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { type Objective, useLoadoutStore } from "@/stores/loadoutStore"
import { Gear } from "./Gear"
import { analyzePiece, diff, review, rotationLabel, setLabel, statLabel } from "./labels"
import { SlotAlternatives } from "./SlotAlternatives"
import { CurrentBuild } from "./Unavailable"
import { useAnalysis } from "./useAnalysis"

const t = text.loadouts
function buildLabel(pieces: Artifact[]) {
  const mains = MAIN_KEYS.flatMap(slot => {
    const piece = pieces.find(p => p.slotKey === slot)
    return piece ? [statLabel(piece.mainStatKey)] : []
  })
  return [setLabel(pieces), mains.join(" / ")].join(" · ")
}

type Props = {
  account: Account
  character: Character
  profile: Profile
  pieces: Artifact[]
  source: Objective
  filters?: OdetteFilters
}
export function Comparison({ account, character, profile, pieces, source, filters }: Props) {
  const exact = !!filters
  const scoring = source === "byScore"
  const scoreProfile = scoring ? profile : undefined
  const slot = useLoadoutStore(s => s.slot)
  const search = useLoadoutStore(s => s.search)
  const current = equipped(account.artifacts, character.key)
  const weapon = account.weapons.find(w => w.location === wielderKey(character.key))
  const builds = [current, pieces].map(group =>
    damageInput(character, weapon, group, profile.rotation, filters?.buffs),
  )
  const valid = builds.filter(b => b !== undefined)
  const answer = useAnalysis(valid.length ? { kind: "damage", builds: valid } : undefined)
  const groups = scoring ? [current, pieces].map(group => group.map(ysinPiece)) : []
  const showRarity =
    !!catalog && groups.some(group => group.length === 5 && group.every(piece => piece.complete))
  const rarity = useAnalysis(
    showRarity ? { kind: "buildRarity", groups, weights: ysinWeights(profile.weights) } : undefined,
  )
  function count(index: number) {
    const n = rarity?.kind === "buildRarity" ? rarity.values[index] : null
    return n ? (n >= 2_000_000 ? "≥ " : "") + formatNumber(n) : rarity ? "—" : t.calculating
  }
  function result(i: number) {
    const build = builds[i]
    if (build && answer?.kind === "damage") return answer.values[valid.indexOf(build)]
  }
  function value(i: number, field: "expected" | "attack" | "recharge" = "expected") {
    if (!builds[i] || answer?.kind === "failed") return "—"
    if (!answer) return t.calculating
    const amount = result(i)?.[field]
    if (amount == null) return "—"
    return field === "recharge" ? `${Number(amount.toFixed(4))}%` : formatNumber(amount)
  }
  if (!pieces.length)
    return (
      <CurrentBuild
        profile={profile}
        scoring={scoring}
        current={current}
        damage={value(0)}
        recharge={scoring ? undefined : value(0, "recharge")}
        rarity={showRarity ? count(0) : undefined}
      />
    )
  const full = current.length === 5
  const currentER = result(0)?.recharge
  const owners = new Set([wielderKey(character.key)])
  const outside =
    full &&
    (filters
      ? current.some(p => p.rarity !== 5 || p.level !== 20) ||
        !fitsSet(current, { ...profile, sets: filters.sets }) ||
        (currentER !== undefined && currentER + 1e-9 < filters.minRecharge)
      : !fitsSet(current, profile) ||
        current.some(p => !matchesMain(p, profile) || !canUse(p, owners, search)))
  const from = result(0)?.expected
  const to = result(1)?.expected
  const proposed = scoring ? totalScore(pieces, profile.weights) : undefined
  const old = scoring && full ? totalScore(current, profile.weights) : undefined
  return (
    <>
      <Panel>
        <CardHeader
          title={t.compare}
          lead={<span className="text-[13px]">{buildLabel(pieces)}</span>}
        >
          <Button
            variant="outline"
            className="btn-s text-[12px]"
            onPress={() => review(profile.key, pieces, source)}
          >
            {t.toApply}
            <ArrowRight className="size-3.5" />
          </Button>
        </CardHeader>
        <div className="grid grid-cols-2 gap-2">
          {[t.current, t.suggested].map((label, i) => (
            <div
              key={label}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-surface-secondary p-3"
            >
              {scoring && proposed !== undefined && (
                <div>
                  <div className="text-[12px] text-muted">
                    {label} · {t.score}
                  </div>
                  <span
                    className={cn("tabular font-semibold text-[22px]", i === 1 && "text-accent")}
                  >
                    {i === 0 ? (old?.toFixed(1) ?? "—") : proposed.toFixed(1)}
                  </span>
                  {i === 1 && old !== undefined && (
                    <span className="tabular ml-2 text-[13px]">{diff(proposed - old)}</span>
                  )}
                  {showRarity && (
                    <div className="tabular text-[12px] text-muted">
                      {t.buildRarity} {count(i)}
                    </div>
                  )}
                </div>
              )}
              <div>
                <div className="text-[12px] text-muted">
                  {!scoring && <>{label} · </>}
                  {t.damage}
                  {i === 0 && outside && (
                    <span className="ml-2 text-(--warn)">{t.outsideFilters}</span>
                  )}
                </div>
                <span
                  className={cn(
                    "tabular font-semibold",
                    scoring ? "text-[17px]" : "text-[22px]",
                    !scoring && i === 1 && "text-(--accent-text)",
                  )}
                >
                  {value(i)}
                </span>
                {i === 1 && from && to ? (
                  <span
                    className={cn(
                      "tabular ml-2 text-[13px]",
                      to < from ? "text-(--err)" : "text-(--ok)",
                    )}
                  >
                    {diff((to / from - 1) * 100, scoring ? 1 : 2)}%
                  </span>
                ) : null}
                {!scoring && (
                  <div className="tabular text-[12px] text-muted">
                    {t.simulatedAttack} {value(i, "attack")} · {text.game.stats.enerRech_}{" "}
                    {value(i, "recharge")}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="text-[12px] leading-relaxed text-muted">
          {answer?.kind === "damage" && answer.rotation && (
            <span className="mr-3 font-medium text-foreground">
              {t.playstyle} · {rotationLabel(profile.key, answer.rotation)}
            </span>
          )}
          {answer?.kind === "failed"
            ? t.calcFailed
            : answer?.kind === "damage" && !answer.rotation
              ? t.noRotation
              : t.damageNote}
        </p>
        <div className="divide-y divide-separator">
          {pieces.map(piece => {
            const oldPiece = current.find(p => p.slotKey === piece.slotKey)
            const same = piece === oldPiece
            return (
              <button
                type="button"
                key={piece.slotKey}
                aria-pressed={exact ? undefined : piece.slotKey === slot}
                className={cn(
                  "grid w-full cursor-pointer grid-cols-[1fr_auto_1fr] items-center gap-x-2 rounded-[9px] p-2.5 text-left transition-colors duration-150 ease-(--ease-out-soft) hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
                  !exact && slot === piece.slotKey && "bg-(--accent-soft)",
                )}
                onClick={() => {
                  if (exact) analyzePiece(piece, profile.key)
                  else useLoadoutStore.getState().filter({ slot: piece.slotKey })
                }}
              >
                {oldPiece ? (
                  <Gear piece={oldPiece} profile={scoreProfile} compact />
                ) : (
                  <span className="text-[13px] text-muted">{t.empty}</span>
                )}
                <ArrowRight aria-hidden className="size-4 text-muted" />
                <Gear
                  piece={piece}
                  profile={scoreProfile}
                  kept={same}
                  compact={!exact}
                  byScore={scoring}
                />
              </button>
            )
          })}
        </div>
      </Panel>
      {!exact && (
        <SlotAlternatives
          account={account}
          character={character}
          profile={profile}
          pieces={pieces}
          scoring={scoring}
          reference={to}
        />
      )}
    </>
  )
}
