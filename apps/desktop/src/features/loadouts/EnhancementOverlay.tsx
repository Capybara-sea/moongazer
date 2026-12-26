// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useRef, useState } from "react"
import type { Account } from "@/domain/account"
import { liveUid } from "@/domain/accounts"
import {
  candidateCounts,
  type EnhancementInput,
  selectUpgrade,
  type Upgrade,
} from "@/domain/loadouts/enhancement"
import EnhancementWorker from "@/domain/loadouts/enhancement.worker?worker"
import { type NextRolls, nextRolls } from "@/domain/loadouts/score"
import { text } from "@/i18n"
import type { OverlayCard } from "@/lib/backend/enhancement"
import { publishLoadoutOverlay } from "@/lib/overlayController"
import { useCurrentAccount } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"
import { useLauncherStore } from "@/stores/launcherStore"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { useArtifactPopup } from "./artifactPopup"
import { obtainedNote, overlayCard, overlayFrame } from "./overlayCard"
import { upgradeComparison } from "./upgradeCard"
import { useDiscard } from "./useDiscard"
import { type Reading, useEnhancementScan } from "./useEnhancementScan"
import { useFarming } from "./useFarming"
import { useListShot } from "./useListShot"

const t = text.loadouts
const state = useLoadoutStore.getState

// Opening WebView2 is asynchronous. A close requested during startup must
// run after it, even if a new snapshot or a page reload supersedes the card.
function send(card: OverlayCard | null) {
  void publishLoadoutOverlay(card).catch(() => {
    if (card && state().overlay) {
      state().filter({
        overlay: false,
        overlayCard: undefined,
        overlayError: t.overlayUnavailable,
      })
    }
  })
}

export function useOverlayAccount() {
  const uid = useLoadoutStore(s => s.uid)
  const ready = useLoadoutStore(s => s.ready)
  const { account, snapshot, selected, artifactsAt } = useCurrentAccount()
  const status = useCaptureStore(s => s.status)
  const loaded = ready && !!account && !!snapshot && snapshot.uid === uid
  const live =
    loaded &&
    selected === null &&
    !!snapshot.session &&
    !!uid &&
    liveUid(status) === uid &&
    !!status?.entered &&
    status.loginAt !== null &&
    snapshot.takenAt >= status.loginAt
  return {
    account: loaded ? account : undefined,
    snapshot,
    artifactsAt,
    loginAt: live ? status.loginAt : null,
  }
}

// Kept outside page Activity boundaries so switching tabs does not pause updates.
export function EnhancementOverlay() {
  const enabled = useLoadoutStore(s => s.overlay)
  const startedAt = useLauncherStore(s => s.status?.startedAt)
  const { account, snapshot, artifactsAt, loginAt } = useOverlayAccount()
  const active = enabled && !!account && !!snapshot
  useEffect(() => {
    if (!active) send(null)
  }, [active])
  if (!active) return null
  return (
    <Monitor
      key={`${snapshot.uid}/${startedAt}`}
      account={account}
      loginAt={loginAt}
      session={snapshot.session}
      artifactsAt={artifactsAt}
    />
  )
}

type Props = {
  account: Account
  loginAt: number | null
  session: number | null
  artifactsAt?: number
}

function Monitor({ account, loginAt, session, artifactsAt }: Props) {
  const live = loginAt !== null
  const shotNotice = useListShot()
  const request = useLoadoutStore(s => s.tileCheck)
  const result = useLoadoutStore(s => s.tileResult)
  const overrides = useLoadoutStore(s => s.settings.overrides)
  const team = useLoadoutStore(s => s.settings.team)
  const borrow = useLoadoutStore(s => s.search.borrow)
  const pinned = useLoadoutStore(s => s.overlayCharacter)
  const recent = useLoadoutStore(s => s.recent[0])
  const { artifacts } = account
  // A materials-only sync can rebuild the account object without changing a
  // single roll. Keep the existing calculation and scan in that case.
  const input = useMemo(
    () =>
      JSON.stringify({
        artifacts,
        settings: { overrides, team, pinned },
        borrow,
        characters: account.characters.map(c => c.key),
      }),
    [artifacts, overrides, team, pinned, borrow, account.characters],
  )
  const data = useMemo<EnhancementInput>(() => JSON.parse(input), [input])
  const popup = useArtifactPopup(data, { session, artifactsAt, loginAt })
  const [ranking, setRanking] = useState<{
    data: EnhancementInput
    character: string
    rows: Upgrade[]
  }>()
  const [reading, setReading] = useState<Reading>()
  const progress = reading?.progress
  // A snapshot can reorder inventory indices while the game stays on the same character.
  const focus =
    reading?.data === data
      ? reading.display
      : {
          character: reading?.display.character,
          carried: reading?.display.carried,
          slot: reading?.display.slot,
        }
  const active = !!reading?.active
  const character = active ? pinned || focus.character : undefined
  const salvage = reading?.salvage
  const tracking = !!progress || !!salvage
  const radar = useDiscard(salvage ? data : undefined)
  const prepared = useRef<NextRolls>(undefined)
  const current = reading?.data === data
  const item = progress?.piece
  const initial = progress?.initial
  const comparison = useMemo(
    () =>
      item && character
        ? upgradeComparison(item, character, data, initial, prepared.current)
        : undefined,
    [data, item, character, initial],
  )
  useEffect(() => {
    if (!current) return
    prepared.current =
      item && comparison?.projection
        ? nextRolls(item, comparison.weights, comparison.projection.base)
        : undefined
  }, [comparison, item, current])
  const farming = useFarming(data, tracking ? undefined : character)
  useEffect(() => {
    if (!character || tracking) return
    const worker = new EnhancementWorker()
    function fail() {
      state().filter({ overlay: false, overlayCard: undefined, overlayError: t.calcFailed })
    }
    worker.onerror = fail
    worker.onmessage = (event: MessageEvent<Upgrade[] | null>) => {
      if (event.data) setRanking({ data, character, rows: event.data })
      else fail()
      worker.terminate()
    }
    worker.postMessage({ ...data, characters: [character] })
    return () => worker.terminate()
  }, [data, character, tracking])
  const rows =
    !tracking && ranking?.data === data && ranking.character === character
      ? ranking.rows
      : undefined
  const { best } = selectUpgrade(rows ?? [], { ...focus, character })
  useEffect(() => {
    state().filter({ scanCounts: rows && candidateCounts(rows) })
  }, [rows])
  useEnhancementScan({ data, loginAt, best, rows, pinned, update: setReading })
  const verified =
    reading?.data === data &&
    !!best &&
    reading.best === best &&
    !!reading.confirmed &&
    !!reading.marker &&
    !request?.running
  const card = active
    ? overlayCard({
        progress,
        salvage: salvage && {
          setKey: salvage.setKey,
          slot: salvage.slot,
          index: reading?.data === data ? salvage.index : undefined,
          ...radar,
        },
        comparison,
        farming,
        verified,
        settings: data.settings,
        borrow,
        selection: reading?.data === data && !request?.running ? reading.selection : undefined,
        artifacts: data.artifacts,
        live,
        recent,
        pinned,
        rows,
        focus,
        failed: reading?.data === data && reading.failed,
      })
    : null
  if (card && reading?.data === data && reading.best === best && !request?.running) {
    card.marker = reading.marker
    if (reading.hint) card.note = reading.hint
  }
  if (card && shotNotice) {
    card.note = shotNotice
  } else if (
    card &&
    !popup &&
    live &&
    !tracking &&
    !request &&
    !reading?.failed &&
    recent?.kind === "obtained"
  ) {
    card.note = obtainedNote(data.artifacts, recent, Date.now()) ?? result ?? card.note
  } else if (card && !tracking && (request || result)) {
    card.note = request ? (request.running ? t.tileChecking : t.tileWaiting) : (result ?? card.note)
    if (request?.running) card.matched = false
  }
  const payload = JSON.stringify(overlayFrame(card, popup, live))
  const background = reading?.background && current
  useEffect(() => {
    const frame: OverlayCard | null = JSON.parse(payload)
    // Leave a preview in Loadouts when the player switches back to Moongazer.
    if (!background) state().filter({ overlayCard: frame && !frame.popupOnly ? frame : undefined })
    send(frame)
  }, [payload, background])
  return null
}
