// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { percent, rollLabels, statLabel } from "@/components/loadouts/labels"
import type { EnhancementInput } from "@/domain/loadouts/enhancement"
import {
  artifactChanges,
  assessment,
  candidate,
  changedArtifacts,
  matches,
  rankCandidate,
  targetsFor,
} from "@/domain/loadouts/radar"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import type { ArtifactPopup } from "@/lib/backend/enhancement"
import type { Batch } from "@/lib/backend/sync"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts
const lifetime = 6000

type Source = { session: number | null; artifactsAt?: number; loginAt: number | null }

// Only a live change event can supply a batch. Reading a snapshot or an
// OCR frame may update the rest of the overlay but cannot create a popup.
export function inventoryPopup(
  data: EnhancementInput,
  batch: Batch | undefined,
  source: Source,
  now: number,
  test: boolean,
): ArtifactPopup | undefined {
  if (
    !batch?.session ||
    batch.session !== source.session ||
    source.loginAt === null ||
    batch.at < source.loginAt ||
    !source.artifactsAt ||
    source.artifactsAt < batch.at ||
    batch.at > now ||
    now - batch.at >= lifetime
  )
    return
  const affected = new Set<string>()
  const added = new Set<string>()
  const removed = new Set<string>()
  for (const { path, before, after } of batch.changes) {
    const [section, id, field] = path
    if (section !== "artifacts" || !id) continue
    affected.add(id)
    if (!field && after === null) {
      removed.add(id)
      added.delete(id)
    } else if (!field && before === null && !removed.has(id)) added.add(id)
  }
  if (!affected.size) return
  const items = changedArtifacts(artifactChanges(batch), data.artifacts)
  const drops = items.filter(
    ({ change, piece }) => change.kind === "obtained" && piece.rarity === 5 && piece.level === 0,
  )
  // A good drop can be the last item in a domain reward. Consider every
  // owned set user, even if the pinned character would pass on the drop.
  let best: ReturnType<typeof candidate> | undefined
  if (drops.length) {
    const targets = targetsFor(data.artifacts, data.settings, data.characters)
    for (const { piece } of drops) {
      for (const target of matches(piece, targets)) {
        const row = candidate(piece, target)
        if (row.comparable && row.delta > 0 && (!best || rankCandidate(row, best) < 0)) best = row
      }
    }
  }
  const prediction = best && assessment(best).prediction
  const promising = best && prediction ? best : undefined
  if (!test && !promising) return
  const event = items[0]
  const sample =
    promising?.piece ??
    event?.piece ??
    data.artifacts.find(p => p.guid && affected.has(p.guid) && !removed.has(p.guid))
  const lock = batch.changes.find(c => c.path[1] === sample?.guid && c.path[2] === "lock")
  const title = promising
    ? t.popupPotential
    : event
      ? t[event.change.kind]
      : lock
        ? lock.after
          ? t.popupLocked
          : t.popupUnlocked
        : added.size
          ? t.obtained
          : t.popupChanged
  const summary = t.popupCounts(added.size, affected.size - added.size - removed.size, removed.size)
  const detail = sample
    ? [
        lookup("artifactSets", sample.setKey).name,
        t.farmSlots[sample.slotKey],
        statLabel(sample.mainStatKey),
        event?.change.from !== undefined && !promising
          ? `+${event.change.from} → +${sample.level}`
          : `+${sample.level}`,
      ]
    : []
  if (promising && prediction) {
    detail.push(
      lookup("characters", promising.profile.key).name,
      t.scrapExpected(promising.expected.toFixed(1)),
      `${t.overlayChance} ${percent(prediction.chance)}`,
    )
  } else if (event) {
    detail.push(...rollLabels(event.piece, event.change))
  }
  return {
    kind: promising ? "potential" : "update",
    title,
    summary,
    detail: detail.join(" · "),
    expires: batch.at + lifetime,
  }
}

export function useArtifactPopup(
  data: EnhancementInput,
  { session, artifactsAt, loginAt }: Source,
) {
  const batch = useLoadoutStore(s => s.artifactBatch)
  const update = useMemo(
    () => inventoryPopup(data, batch, { session, artifactsAt, loginAt }, Date.now(), false),
    [data, batch, session, artifactsAt, loginAt],
  )
  return update && update.expires > Date.now() ? update : undefined
}
