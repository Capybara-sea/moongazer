// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef } from "react"
import {
  candidateCounts,
  type EnhancementInput,
  enhancementSet,
  type Focus,
  type Upgrade,
} from "@/domain/loadouts/enhancement"
import { overlayActivity } from "@/domain/loadouts/overlayActivity"
import {
  type CharacterContext,
  followCharacter,
  panelDisplay,
  panelIndex,
} from "@/domain/loadouts/panel"
import { type SalvageFocus, salvageReader } from "@/domain/loadouts/salvage"
import { scanReport } from "@/domain/loadouts/scanReport"
import { visuallyUnique } from "@/domain/loadouts/screen"
import { type Guidance, selectionReader, tileOrder } from "@/domain/loadouts/tiles"
import { type EnhancementProgress, upgradeTracker } from "@/domain/loadouts/upgradeTracker"
import { text } from "@/i18n"
import { type Marker, type PanelRead, readEnhancementPanel } from "@/lib/backend/enhancement"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { checkScope, stopCheck, tryTileCheck, useTileCheck } from "./tileCheck"
import { finishShot } from "./useListShot"

const state = useLoadoutStore.getState
const t = text.loadouts

export type Reading = {
  data: EnhancementInput
  active: boolean
  background?: boolean
  display: Focus
  failed: boolean
  best?: Upgrade
  marker?: Marker
  confirmed?: boolean
  selection?: "verified" | "preview"
  hint?: string
  progress?: EnhancementProgress
  salvage?: SalvageFocus
}

type Options = {
  data: EnhancementInput
  loginAt: number | null
  best?: Upgrade
  rows?: Upgrade[]
  pinned: string
  update: Dispatch<SetStateAction<Reading | undefined>>
}

export function useEnhancementScan({ data, loginAt, best, rows, pinned, update }: Options) {
  const context = useRef<CharacterContext | undefined>(undefined)
  const salvagePage = useMemo(salvageReader, [])
  const activity = useMemo(overlayActivity, [])
  const pending = useRef(Promise.resolve())
  const track = useMemo(upgradeTracker, [])
  useEffect(() => {
    if (loginAt === null || activity.standby()) return
    const progress = track.sync(data.artifacts, Date.now())
    if (!progress) return
    // Never wait for an in-flight OCR request to finish an observed roll.
    update(old =>
      old?.active && !old.salvage
        ? {
            active: true,
            data,
            display: {
              character: old.display.character,
              carried: old.display.carried,
              slot: progress.piece?.slotKey,
            },
            failed: false,
            progress,
          }
        : old,
    )
  }, [data, loginAt, track, update, activity])
  // Recomputing the best upgrade must not discard a read of the selected piece.
  const { index, readSelection, display } = useMemo(
    () => ({
      index: panelIndex(data.artifacts, data.characters),
      readSelection: selectionReader(),
      display: panelDisplay(),
    }),
    [data],
  )
  useTileCheck(data, loginAt, pinned)
  useEffect(() => {
    let stopped = false
    let timer: number
    let delay = 0
    const order = tileOrder()
    const target = best && data.artifacts[best.index]
    const unique = !target || visuallyUnique(target, data.artifacts)
    let sawArtifact = false
    function queue() {
      // Do not overlap OCR when the ranking or scope changes.
      pending.current = pending.current.then(scan, scan)
    }
    async function scan() {
      if (stopped) return
      let failed = false
      let panel: PanelRead | null = null
      const shot = state().shotRequest
      const capture =
        !!shot && (sawArtifact || !!shot.save) && shot.expires > Date.now() && !state().tileCheck
      try {
        panel = await readEnhancementPanel(
          index.words,
          capture,
          delay,
          capture && !!shot?.save,
          activity.standby() && !state().tileCheck,
        )
      } catch {
        failed = true
      }
      if (stopped || !state().overlay) return
      sawArtifact =
        !!panel && (panel.list || panel.view === "artifact" || panel.view === "enhancement")
      const now = Date.now()
      const matched = panel ? index.match(panel) : {}
      const salvage = salvagePage(panel, index.sets, matched, now, failed)
      const active = activity.observe(panel, !!salvage, failed, now)
      const next = followCharacter(context.current, salvage ? "salvage" : panel?.view, matched, now)
      context.current = next.context
      const { focus } = next
      const character = pinned || focus.character
      const canCheck = !!pinned || next.context?.seenAt !== undefined
      const conflict = !!pinned && !!focus.character && pinned !== focus.character
      checkScope(!!panel, canCheck ? character : undefined)
      if (conflict && state().tileCheck) stopCheck(t.tileWrongCharacter)
      const reading: Reading = {
        data,
        active,
        background: !panel && !failed,
        display: display(panel, focus, pinned, now),
        failed,
        best,
        salvage,
      }
      const selection = readSelection(
        !active || salvage ? null : panel,
        conflict && !focus.carried ? undefined : character,
        focus,
        now,
      )
      const held = selection === "held"
      if (!held) reading.selection = selection
      if (!held) {
        const progress = track(
          panel,
          index,
          data.artifacts,
          selection === "verified" ? focus.index : undefined,
          now,
          loginAt !== null,
        )
        if (active && !salvage) reading.progress = progress
      }
      let reviewed = false
      let guide: Guidance | undefined
      if (
        !panel ||
        !character ||
        !focus.slot ||
        (best && (character !== best.character || focus.slot !== best.slot)) ||
        (conflict && !focus.carried) ||
        !panel.list ||
        !panel.grid.length
      ) {
        order.clear()
        if (panel && best && !reading.progress && !reading.salvage) {
          if (conflict && !focus.carried) reading.hint = t.tileWrongCharacter
          else if (!panel.list && !reading.selection) reading.hint = t.tileNeedList
          else if (panel.list && !panel.grid.length) reading.hint = t.tileNoGrid
        }
      } else if (!held) {
        guide = order.observe(panel, character, focus, best?.index, now)
        if (!best && rows && state().tileCheck) stopCheck(t.overlayNone)
        if (!unique || focus.ambiguous) {
          reading.hint = t.tileIdentical
          if (state().tileCheck) stopCheck(t.tileIdentical)
        } else if (panel.active === null) reading.hint = t.tileNoSelection
        else if (focus.index === undefined) {
          if (focus.possible !== undefined)
            reading.hint = reading.selection === "preview" ? t.tilePreview : t.tileStabilizing
          else if (panel.set === null || panel.main === null || panel.stats.length < 3)
            reading.hint = t.tileReading(panel.stats.length)
          else reading.hint = t.tileIncomplete
        } else if (!guide.stable) reading.hint = t.tileStabilizing
        else if (best) {
          reading.marker = guide.marker
          reading.confirmed = guide.confirmed
          if (guide.position !== undefined && !guide.confirmed)
            reading.hint = t.tileLocated(guide.position + 1)
          else if (!guide.confirmed)
            reading.hint =
              guide.checked === panel.grid.length
                ? t.tileMissing
                : t.tileProgress(guide.checked, panel.grid.length)
          if (
            loginAt !== null &&
            canCheck &&
            !shot &&
            !conflict &&
            state().tileCheck &&
            panel.grid.length <= 24
          ) {
            const panels = await tryTileCheck({
              inventory: data.artifacts,
              best,
              guidance: guide,
              candidates: index.candidates(best.slot),
              words: index.words,
              loginAt,
            })
            if (stopped) return
            if (panels) {
              order.clear()
              const at = Date.now()
              if (context.current?.seenAt !== undefined) context.current.seenAt = at
              for (const sample of panels) {
                order.observe(sample, character, index.match(sample), best.index, at, true)
              }
            } else order.clear()
            readSelection(null, undefined, {}, now)
            reviewed = true
          }
        }
      }
      if (stopped) return
      if (panel && !reviewed) {
        const scoped = character
          ? rows?.filter(
              row => row.character === character && (!focus.slot || row.slot === focus.slot),
            )
          : undefined
        const report = scanReport({
          at: now,
          live: loginAt !== null,
          panel,
          focus,
          selectionRead: reading.selection === "verified",
          previewScore: reading.selection === "preview",
          pinned,
          targetSets:
            active && !salvage && character
              ? enhancementSet(data.artifacts, character, data.settings).profile.sets
              : undefined,
          candidates: scoped && candidateCounts(scoped),
          checked: order.checked(),
          position: reading.marker ? guide?.position : undefined,
          ambiguous: !!focus.ambiguous || (character === best?.character && !!target && !unique),
          marker: reading.marker,
          confirmed: !!reading.confirmed,
        })
        state().filter({ scanReport: report })
        if (shot && panel.preview) {
          void finishShot(shot, {
            image: panel.preview,
            report,
            rects: reading.marker?.rects ?? [],
          })
        }
      }
      if (failed && shot && shot === state().shotRequest)
        state().filter({
          shotRequest: undefined,
          shotError: t.overlayFallback,
          shotNotice: shot.save ? t.overlayFallback : undefined,
        })
      if (!reviewed && !held) {
        update(reading)
        state().filter({ overlayError: failed ? t.overlayFallback : undefined })
      }
      if (failed) {
        delay = 0
        timer = window.setTimeout(queue, active ? 350 : 2500)
        return
      }
      const confirming =
        character &&
        !conflict &&
        !selection &&
        (focus.index !== undefined ||
          (focus.possible !== undefined && panel?.list && panel.active !== null))
      const confirmingSalvage =
        panel?.view === "salvage" && matched.index !== undefined && salvage?.index === undefined
      delay = activity.delay(reviewed || !!confirming || confirmingSalvage)
      queue()
    }
    queue()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [
    data,
    index,
    readSelection,
    display,
    loginAt,
    best,
    rows,
    pinned,
    update,
    track,
    salvagePage,
    activity,
  ])
}
