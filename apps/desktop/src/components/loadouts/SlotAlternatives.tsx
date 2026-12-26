// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine } from "@/components/EmptyState"
import { Panel } from "@/components/Panel"
import { Segmented } from "@/components/Segmented"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import { type Artifact, type Character, SLOTS } from "@/domain/good"
import { alternatives, replacementPieces } from "@/domain/loadouts/optimize"
import type { Profile } from "@/domain/loadouts/profiles"
import { rankedScore } from "@/domain/loadouts/score"
import { damageInput } from "@/domain/loadouts/ysin"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { Gear } from "./Gear"
import { analyzePiece, diff } from "./labels"
import { useAnalysis } from "./useAnalysis"

const t = text.loadouts
type Props = {
  account: Account
  character: Character
  profile: Profile
  pieces: Artifact[]
  scoring: boolean
  reference?: number
}

export function SlotAlternatives({
  account,
  character,
  profile,
  pieces,
  scoring,
  reference,
}: Props) {
  const slot = useLoadoutStore(s => s.slot)
  const search = useLoadoutStore(s => s.search)
  const scoreProfile = scoring ? profile : undefined
  const chosen = pieces.find(piece => piece.slotKey === slot)
  const weapon = account.weapons.find(w => w.location === wielderKey(character.key))
  const candidates = scoring
    ? alternatives(account.artifacts, pieces, profile, slot, search)
        .slice(0, 5)
        .map(p => p.piece)
    : replacementPieces(account.artifacts, pieces, profile, slot, search)
  const builds = candidates.map(piece =>
    damageInput(
      character,
      weapon,
      pieces.map(p => (p.slotKey === slot ? piece : p)),
      profile.rotation,
    ),
  )
  const valid = builds.filter(b => b !== undefined)
  const answer = useAnalysis(valid.length ? { kind: "damage", builds: valid } : undefined)
  const byBuild = new Map(
    valid.map((build, i) => [
      build,
      answer?.kind === "damage" ? answer.values[i]?.expected : undefined,
    ]),
  )
  const changes = candidates.map((piece, i) => {
    const build = builds[i]
    return { piece, damage: build && byBuild.get(build) }
  })
  const picks = scoring
    ? changes
    : changes
        .filter(p => p.damage)
        .sort((a, b) => (b.damage ?? 0) - (a.damage ?? 0))
        .slice(0, 5)
  return (
    <Panel>
      <CardHeader title={t.alternatives}>
        <Segmented
          label={t.slot}
          value={slot}
          options={SLOTS.map(value => ({ value, label: text.game.slots[value] }))}
          onPick={value => useLoadoutStore.getState().filter({ slot: value })}
        />
      </CardHeader>
      <p className="text-[12px] text-muted">{scoring ? t.altNote : t.altDamage}</p>
      {chosen && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-(--accent-soft) p-3">
          <div className="min-w-0 flex-[1_1_280px]">
            <Gear piece={chosen} profile={scoreProfile} byScore={scoring} />
          </div>
          <Button
            variant="outline"
            className="btn-s text-[12px]"
            onPress={() => analyzePiece(chosen, profile.key)}
          >
            {t.detail}
          </Button>
        </div>
      )}
      {picks.length === 0 && (
        <EmptyLine>
          {!scoring && valid.length && !answer
            ? t.calculating
            : answer?.kind === "failed"
              ? t.calcFailed
              : t.noAlternatives}
        </EmptyLine>
      )}
      {picks.map(({ piece, damage }) => (
        <div
          className="flex flex-wrap items-center gap-3 border-separator border-t pt-3"
          key={piece.guid ?? String(account.artifacts.indexOf(piece))}
        >
          <div className="min-w-0 flex-[1_1_280px]">
            <Gear piece={piece} profile={scoreProfile} byScore={scoring} />
          </div>
          <div className="tabular space-y-1 text-right text-[12px]">
            {scoring && chosen && (
              <div>
                {t.rank} {diff(rankedScore(piece, profile) - rankedScore(chosen, profile))}
              </div>
            )}
            <div className={scoring ? "text-muted" : "font-semibold"}>
              {t.damage}{" "}
              {damage ? formatNumber(damage) : valid.length && !answer ? t.calculating : "—"}
            </div>
            {!scoring && reference !== undefined && reference > 0 && damage && (
              <div className="text-muted">{diff((damage / reference - 1) * 100, 2)}%</div>
            )}
          </div>
          <Button
            variant="outline"
            className="btn-s text-[12px]"
            onPress={() => analyzePiece(piece, profile.key)}
          >
            {t.detail}
          </Button>
        </div>
      ))}
    </Panel>
  )
}
