// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ScanLine } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyState } from "@/components/EmptyState"
import { Gear, SearchFilters } from "@/components/loadouts/Gear"
import { SearchStatus, useBuildSearch } from "@/components/loadouts/useBuildSearch"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import type { Artifact, Character } from "@/domain/good"
import { equipped, resolvePlan } from "@/domain/loadouts/optimize"
import { screenTarget, visuallyUnique } from "@/domain/loadouts/screen"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import {
  cancelArtifactInspection,
  type Inspection,
  inspectArtifact,
} from "@/lib/backend/artifactScreen"
import { cn } from "@/lib/cn"
import { WINDOWS } from "@/lib/platform"
import { useCurrentSnapshot } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts
function errorMessage(error: unknown) {
  const kind = toBackendError(error).kind
  switch (kind) {
    case "noGame":
    case "size":
    case "capture":
    case "ocr":
    case "changed":
    case "blocked":
    case "busy":
      return t[kind]
    default:
      return t.capture
  }
}
type Props = { account: Account; character: Character }
export function Apply({ account, character }: Props) {
  const review = useLoadoutStore(s =>
    s.review?.character === character.key ? s.review : undefined,
  )
  const result = useBuildSearch(account, character, !review)
  const build = useMemo(
    () => (review ? resolvePlan(account.artifacts, review.pieces) : result.pieces),
    [account.artifacts, review, result.pieces],
  )
  const current =
    !build && !review && !result.pending ? equipped(account.artifacts, character.key) : []
  return (
    <div className="flex flex-col gap-4">
      {review ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span>
            {t.verifyPlan} · {t[review.source]}
          </span>
          <Button
            className="btn-s text-[12px]"
            variant="outline"
            onPress={() => useLoadoutStore.getState().filter({ review: undefined })}
          >
            {t.autoPlan}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px]">
              {t.verifyPlan} · {t[result.objective]}
            </span>
            {result.objective !== "byAStar" && <SearchFilters />}
            <Button
              variant="outline"
              className="btn-s text-[12px]"
              onPress={() => useLoadoutStore.getState().filter({ view: "character" })}
            >
              {t.character}
            </Button>
          </div>
          <SearchStatus result={result} inventory={account.artifacts} />
        </>
      )}
      {review && !build && <EmptyState>{t.noLongerAvailable}</EmptyState>}
      {(build || (current.length > 0 && current.length <= 5)) && (
        <Review
          key={character.key}
          account={account}
          character={character}
          build={build ?? current}
          readOnly={!build}
        />
      )}
    </div>
  )
}

type ReviewProps = Props & { build: Artifact[]; readOnly: boolean }
function Review({ account, character, build, readOnly }: ReviewProps) {
  const { selected, snapshot } = useCurrentSnapshot()
  const status = useCaptureStore(s => s.status)
  const live =
    !readOnly &&
    selected === null &&
    !!snapshot?.session &&
    !!snapshot.uid &&
    snapshot.uid === status?.account?.uid &&
    status.phase === "connected" &&
    status.settled &&
    status.entered &&
    status.loginAt !== null &&
    snapshot.takenAt >= status.loginAt
  const loginAt = live ? status.loginAt : null
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState<{ signature: string; result: Inspection; guid?: string }>()
  const [error, setError] = useState<string>()
  const targets = build.map(p => screenTarget(p, character.key))
  const signature = JSON.stringify([
    readOnly,
    targets,
    build.map(p => [p.guid, p.location, visuallyUnique(p, account.artifacts)]),
    snapshot?.session,
    loginAt,
  ])
  const result = attempt?.signature === signature ? attempt.result : undefined
  const index = result?.index
  const piece = index !== undefined && index !== null ? build[index] : undefined
  const unique = piece && visuallyUnique(piece, account.artifacts)
  const isWorn = piece?.location === wielderKey(character.key)
  const confirmed =
    attempt?.result.status === "clicked" &&
    !!attempt.guid &&
    account.artifacts.some(p => p.guid === attempt.guid && p.location === wielderKey(character.key))
  const applicable = live && result?.status === "ready" && !!piece?.guid && unique && !isWorn
  useEffect(() => {
    if (!WINDOWS || !signature) return
    return () => {
      void cancelArtifactInspection().catch(() => {
        // The backend still expires unused scans and checks the live login before clicking.
      })
    }
  }, [signature])
  useEffect(() => {
    if (result?.status !== "ready" || !live) return
    const timer = window.setTimeout(() => {
      setAttempt(undefined)
      setError(t.expired)
    }, 60000)
    return () => window.clearTimeout(timer)
  }, [result, live])
  async function run(apply: number | null) {
    if (busy || (apply !== null && !applicable)) return
    setBusy(true)
    setError(undefined)
    setAttempt(undefined)
    try {
      const result = await inspectArtifact(targets, apply, loginAt)
      setAttempt({
        signature,
        result,
        guid: result.index === null ? undefined : build[result.index]?.guid,
      })
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Panel>
        <CardHeader title={t.screen}>
          <Button
            variant="outline"
            className="btn-s text-[12px]"
            isDisabled={!WINDOWS || busy}
            onPress={() => void run(null)}
          >
            <ScanLine className="size-4" />
            {t.scan}
          </Button>
          {!readOnly && (
            <Button
              className="btn-s text-[12px]"
              isDisabled={!applicable || busy}
              onPress={() => {
                if (index != null) void run(index)
              }}
            >
              {t.confirmEquip}
            </Button>
          )}
          {busy && (
            <Button
              variant="outline"
              className="btn-s text-[12px]"
              onPress={() => void cancelArtifactInspection().catch(() => setError(t.capture))}
            >
              {t.stop}
            </Button>
          )}
        </CardHeader>
        <p className="text-[13px] leading-relaxed">
          {readOnly ? (
            t.scanCurrent
          ) : (
            <>
              {t.screenInfo} {t.screenInfoApply}
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-3 text-[12px] text-muted">
          {!WINDOWS ? (
            t.windowsOnly
          ) : (
            <>
              <span>{t.localOcr}</span>
              {!readOnly && !live && <span>{t.needLive}</span>}
            </>
          )}
        </div>
        {busy && (
          <p className="text-[13px] text-accent" role="status">
            {t.checkTime}
          </p>
        )}
        {!readOnly && confirmed ? (
          <p className="text-[13px] text-accent">{t.equipped}</p>
        ) : (
          result && (
            <p className="text-[13px] text-accent">
              {piece && !unique
                ? t.duplicate
                : readOnly && (result.status === "ready" || result.status === "noButton")
                  ? t.checkedOnly
                  : isWorn && result.status === "ready"
                    ? t.unchanged
                    : t[result.status]}
            </p>
          )
        )}
      </Panel>
      {error && <Notice title={error} tone="warn" />}
      <Panel>
        <CardHeader title={readOnly ? t.current : t.verifyPlan} />
        {build.map(item => (
          <div
            key={item.slotKey}
            className={cn(
              "rounded-xl border p-3",
              item === piece ? "border-accent bg-(--accent-soft)" : "border-border",
            )}
          >
            <Gear piece={item} kept={item.location === wielderKey(character.key)} />
          </div>
        ))}
      </Panel>
    </>
  )
}
