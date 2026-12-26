// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useMemo, useRef } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CheckboxField } from "@/components/CheckboxField"
import { EmptyState } from "@/components/EmptyState"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Gear } from "@/components/loadouts/Gear"
import { diff, pieceId, rollLabels } from "@/components/loadouts/labels"
import { Pager } from "@/components/Pager"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import { type Artifact, SLOTS } from "@/domain/good"
import { profileFor } from "@/domain/loadouts/profiles"
import { changedArtifacts, radar, setTargets, targetsFor } from "@/domain/loadouts/radar"
import { pieceScore } from "@/domain/loadouts/score"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber, formatTimeWithSeconds } from "@/lib/format"
import { usePages } from "@/lib/usePages"
import { useAccountStore } from "@/stores/accountStore"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { Analysis, Reshape } from "./Analysis"

const t = text.loadouts
type Props = { account: Account; character: { key: string }; reshape: boolean }
export function Radar({ account, character, reshape }: Props) {
  const { artifacts, characters } = account
  const recent = useLoadoutStore(s => s.recent)
  const selected = useAccountStore(s => s.shownSelected)
  const settings = useLoadoutStore(s => s.settings)
  const slot = useLoadoutStore(s => s.radarSlot)
  const set = useLoadoutStore(s => s.radarSet)
  const includeMax = useLoadoutStore(s => s.includeMax)
  const ownedOnly = useLoadoutStore(s => s.ownedOnly)
  const focus = useLoadoutStore(s => s.focus)
  const { filter } = useLoadoutStore.getState()
  const profile = profileFor(character.key, settings)
  const panel = useRef<HTMLDivElement>(null)
  const targets = useMemo(
    () => targetsFor(artifacts, settings, ownedOnly ? characters.map(c => c.key) : undefined),
    [artifacts, settings, ownedOnly, characters],
  )
  const sets = useMemo(
    () =>
      [...new Set(artifacts.filter(p => p.rarity === 5).map(a => a.setKey))]
        .map(value => ({ value, label: lookup("artifactSets", value).name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [artifacts],
  )
  const rows = useMemo(() => {
    const pool = artifacts.filter(p => (!slot || p.slotKey === slot) && (!set || p.setKey === set))
    if (!reshape) return radar(pool, targets, includeMax)
    const owner = wielderKey(character.key)
    const profile = profileFor(character.key, settings)
    return pool
      .filter(piece => piece.rarity === 5 && piece.level === 20)
      .map(piece => ({
        piece,
        profile,
        expected: pieceScore(piece, profile.weights),
        delta: 0,
        comparable: false,
      }))
      .sort(
        (a, b) =>
          Number(b.piece.location === owner) - Number(a.piece.location === owner) ||
          Number(profile.sets.includes(b.piece.setKey)) -
            Number(profile.sets.includes(a.piece.setKey)) ||
          b.expected - a.expected,
      )
  }, [artifacts, slot, set, reshape, targets, character.key, settings, includeMax])
  const { page, pages, visible, setPage } = usePages(rows, 12, [
    slot,
    set,
    ownedOnly,
    includeMax,
    reshape,
    character.key,
    selected,
  ])
  const focused =
    focus &&
    artifacts.find(p => (typeof focus.item === "string" ? p.guid === focus.item : p === focus.item))
  const reference =
    focused && focus?.reference && characters.some(c => c.key === focus.reference)
      ? profileFor(focus.reference, settings)
      : undefined
  const worn =
    reference &&
    focused &&
    artifacts.find(p => p.location === wielderKey(reference.key) && p.slotKey === focused.slotKey)
  const chosen =
    focused && (!reshape || (focused.level === 20 && focused.rarity === 5))
      ? focused
      : visible[0]?.piece
  const pick = (piece: Artifact) => {
    filter({ focus: { item: piece.guid ?? piece } })
    panel.current?.scrollIntoView({ block: "start" })
  }
  const changes = selected === null ? changedArtifacts(recent, artifacts) : []
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!reshape && changes.length > 0 && (
        <Panel>
          <CardHeader title={t.recent}>
            <Button
              className="btn-s text-[12px]"
              variant="outline"
              onPress={useLoadoutStore.getState().clear}
            >
              {t.close}
            </Button>
          </CardHeader>
          <div className="flex max-h-44 flex-col gap-2 overflow-auto">
            {changes.map(({ piece, change }) => (
              <button
                key={change.guid}
                type="button"
                className="flex cursor-pointer flex-wrap items-center gap-3 rounded-lg p-2 text-left text-[12px] transition-colors duration-150 ease-(--ease-out-soft) hover:bg-surface-secondary motion-reduce:transition-none"
                onClick={() => pick(piece)}
              >
                <span className="tabular text-muted">{formatTimeWithSeconds(change.at)}</span>
                <span className="font-medium text-accent">{t[change.kind]}</span>
                <span>
                  {lookup("artifactSets", piece.setKey).name} · {text.game.slots[piece.slotKey]}
                </span>
                <span>
                  {change.from !== undefined && `+${change.from} → `}+{piece.level}
                </span>
                <span className="tabular text-muted">{rollLabels(piece, change).join(" · ")}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <LabeledSelect
          label={t.slot}
          value={slot}
          className="w-48"
          options={[
            { value: "", label: t.allSlots },
            ...SLOTS.map(value => ({ value, label: text.game.slots[value] })),
          ]}
          onChange={radarSlot => filter({ radarSlot, focus: undefined })}
        />
        <LabeledSelect
          label={text.artifacts.set}
          value={set}
          className="w-60"
          options={[{ value: "", label: text.artifacts.allSets }, ...sets]}
          onChange={radarSet => filter({ radarSet, focus: undefined })}
        />
        {!reshape && (
          <CheckboxField
            label={t.owned}
            checked={ownedOnly}
            onChange={value => filter({ ownedOnly: value, focus: undefined })}
          />
        )}
        {!reshape && (
          <CheckboxField
            label={t.includeMax}
            checked={includeMax}
            onChange={includeMax => filter({ includeMax, focus: undefined })}
          />
        )}
        <span className="ml-auto text-[13px] text-muted">
          {text.artifacts.shown(formatNumber(rows.length), formatNumber(artifacts.length))}
        </span>
      </div>
      {chosen && (
        <div className="scroll-mt-5" ref={panel}>
          {reshape ? (
            <Reshape piece={chosen} profile={profile} />
          ) : (
            <Analysis
              piece={chosen}
              targets={setTargets(chosen, targets)}
              reference={
                reference && { profile: reference, worn: worn ? { [worn.slotKey]: worn } : {} }
              }
            />
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState>{!reshape && !targets.size ? t.noSets : text.artifacts.none}</EmptyState>
      ) : (
        <Panel>
          <CardHeader title={reshape ? t.choosePiece : t.radar} />
          {!reshape && <p className="text-[12px] text-muted">{t.radarNote}</p>}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,330px),1fr))] gap-2">
            {visible.map(({ piece, profile, expected, delta, comparable }) => (
              <button
                type="button"
                key={pieceId(piece, artifacts)}
                onClick={() => pick(piece)}
                aria-pressed={piece === chosen}
                className={cn(
                  "cursor-pointer space-y-2 rounded-xl border p-3 text-left transition-colors duration-150 ease-(--ease-out-soft) hover:border-accent focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
                  piece === chosen ? "border-accent bg-(--accent-soft)" : "border-border",
                )}
              >
                <Gear piece={piece} profile={profile} />
                {!reshape && (
                  <div className="tabular flex flex-wrap items-center justify-between gap-x-2 text-[12px]">
                    <span>{lookup("characters", profile.key).name}</span>
                    <span className="text-accent">
                      {piece.level === 20 ? t.now : t.expected} {expected.toFixed(1)}{" "}
                      {comparable ? `(${diff(delta)})` : ""}
                    </span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </Panel>
      )}
      <Pager
        page={page}
        pages={pages}
        onPage={next => {
          filter({ focus: undefined })
          setPage(next)
          panel.current?.scrollIntoView({ block: "start" })
        }}
      />
    </div>
  )
}
