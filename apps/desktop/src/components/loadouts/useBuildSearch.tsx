// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useState } from "react"
import { Notice } from "@/components/Notice"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import type { Artifact, Character } from "@/domain/good"
import type { DamageResult } from "@/domain/loadouts/damageSearch"
import { optimize } from "@/domain/loadouts/optimize"
import { profileFor } from "@/domain/loadouts/profiles"
import { damageCandidates, odetteCandidates } from "@/domain/loadouts/ysin"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { SetComparison } from "./SetComparison"
import { Unavailable } from "./Unavailable"
import { useAnalysis } from "./useAnalysis"

const t = text.loadouts

// A direct visit to the review page must use the same objective and constraints
// as the character page. A saved review already has its own list of pieces.
export function useBuildSearch(account: Account, character: Character, enabled: boolean) {
  const settings = useLoadoutStore(s => s.settings)
  const search = useLoadoutStore(s => s.search)
  const selected = useLoadoutStore(s => s.objective)
  const objective = selected === "byAStar" && character.key !== "Odette" ? "byDamage" : selected
  const filters = useLoadoutStore(s => s.odetteFilters)
  const preferences = useMemo(() => profileFor(character.key, settings), [character.key, settings])
  const profile = useMemo(
    () => (objective === "bySets" ? { ...preferences, sets: [] } : preferences),
    [preferences, objective],
  )
  const weapon = account.weapons.find(w => w.location === wielderKey(character.key))
  const scored = useMemo(
    () =>
      enabled && objective === "byScore"
        ? optimize(account.artifacts, [profile], search)?.[0]
        : undefined,
    [enabled, objective, account.artifacts, profile, search],
  )
  const study = useMemo(() => {
    if (!enabled || objective === "byScore") return
    return objective === "byAStar"
      ? odetteCandidates(character, weapon, account.artifacts, filters)
      : damageCandidates(character, weapon, account.artifacts, profile, search)
  }, [enabled, objective, weapon, account.artifacts, character, profile, search, filters])
  const missing = study?.slots.some(slot => !slot.length)
  const quick = useAnalysis(missing ? undefined : study)
  // Tie an explicit verification to this exact inventory, character and
  // rotation. Changing the search cancels its isolated worker.
  const [check, setCheck] = useState<{
    quick: DamageResult
    best: DamageResult
    stopped: boolean
    run: number
  }>()
  const active = quick?.kind === "search" && check?.quick === quick ? check : undefined
  const full = useAnalysis(
    active && !active.stopped && study?.kind === "search"
      ? {
          ...study,
          base: { ...study.base, rotation: active.best.rotation },
          verifyFrom: active.best.indices,
        }
      : undefined,
    active?.run,
  )
  const verification = full?.kind === "search" ? full : active?.best
  const response = verification ? { ...verification, kind: "search" as const } : quick
  const checking =
    !!active && !active.stopped && (!full || (full.kind === "search" && !!full.checking))
  function toggleVerification() {
    if (quick?.kind !== "search") return
    setCheck({
      quick,
      best: { ...(verification ?? quick), checking: false },
      stopped: checking,
      run: (check?.run ?? 0) + 1,
    })
  }
  const pending = !!study && !missing && !response
  const answer = response?.kind === "search" || response?.kind === "odette" ? response : undefined
  const winner = answer?.indices.map(i => account.artifacts[i]).filter(p => !!p)
  const pieces = winner?.length === 5 ? winner : scored
  const rotation = answer?.rotation ?? (objective === "byAStar" ? undefined : profile.rotation)
  return {
    objective,
    preferences,
    profile,
    filters,
    pending,
    pieces,
    rotation,
    answer,
    checking,
    toggleVerification,
    verificationFailed: full?.kind === "failed",
    skipped: study?.kind === "search" ? study.skipped : undefined,
    missing,
    hasWeapon: !!weapon,
    supported: !!study,
    failed: response?.kind === "failed",
  }
}

type Result = ReturnType<typeof useBuildSearch>

export function SearchStatus({ result, inventory }: { result: Result; inventory: Artifact[] }) {
  const { objective, profile, filters, pending, pieces, answer, missing } = result
  const exact = objective === "byAStar"
  if (pending)
    return (
      <p className="text-[12px] text-muted" role="status">
        {exact ? t.aStarSearching : t.calculating}
      </p>
    )
  if (answer?.kind === "search" && (pieces || answer.tested < answer.total || result.checking)) {
    return (
      <SetComparison
        inventory={inventory}
        answer={answer}
        skipped={result.skipped}
        checking={result.checking}
        failed={result.verificationFailed}
        onToggle={result.toggleVerification}
      />
    )
  }
  if (pieces && answer?.kind === "odette") {
    const borrowed = pieces.filter(p => p.location && p.location !== wielderKey(profile.key)).length
    return (
      <p className="text-[12px] text-muted" role="status">
        {t.aStarResult(formatNumber(answer.total), borrowed)}
      </p>
    )
  }
  if (objective === "byScore")
    return pieces ? null : <Unavailable inventory={inventory} team={[profile]} />
  if (!result.hasWeapon) return <Notice tone="warn" title={t.noDamageWeapon} />
  if (exact) {
    const reason = answer?.kind === "odette" && answer.infeasible
    const failure = missing
      ? t.aStarMissing
      : reason === "sets"
        ? t.aStarSets
        : reason === "recharge"
          ? t.aStarRecharge(filters.minRecharge)
          : t.aStarFailed
    return <Notice tone="warn" title={failure} />
  }
  if (result.skipped && !result.failed)
    return <Notice tone="warn" title={t.missingArtifactData(formatNumber(result.skipped))} />
  if (missing || (answer?.kind === "search" && !answer.tested))
    return <Unavailable inventory={inventory} team={[profile]} />
  return (
    <Notice
      tone="warn"
      title={result.failed ? t.calcFailed : result.supported ? t.noRotation : t.noDamage}
    />
  )
}
