// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronDown, FileDown, FileUp, ScanLine, Trash2 } from "lucide-react"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import { Fold } from "@/components/Fold"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { RollReset } from "@/components/RollingNumber"
import { StatusDot } from "@/components/StatusDot"
import { UidLine } from "@/components/UidLine"
import { gameView, importedAt } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { Game } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import { shownUid } from "@/lib/format"
import { WINDOWS } from "@/lib/platform"
import { useRoute } from "@/lib/route"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useGameStore } from "@/stores/gameStore"
import { DiscScan } from "./DiscScan"
import { GameImport } from "./GameImport"
import { GameLists } from "./GameLists"
import { GameOverlayStatus, GameOverlayToggle } from "./GameOverlay"
import { GameOverview, GameSummary } from "./GameOverview"
import { GameScan } from "./GameScan"
import { SyncStatus } from "./SyncStatus"

const t = text.games

export function GamePage({ game }: { game: Game }) {
  const route = useRoute()
  const view = gameView(route.page === game ? route.param : undefined)
  const { profiles, uid, preview, error, message, busy, loaded, sync, syncError, scanning } =
    useGameStore(s => s[game])
  const masked = useAppearanceStore(s => s.maskUid)
  const profile = profiles.find(p => p.uid === uid) ?? profiles[0]
  const [deleting, setDeleting] = useState<number | null>(null)
  const [scanView, setScanView] = useState<string>()
  const scanId = useId()
  const overview = view === "overview"
  const discs = game === "zzz" && (view === "gear" || overview)
  const screen = view === "characters" || view === "weapons" || (view === "gear" && game === "hsr")
  const canScan = WINDOWS && (discs || screen)
  const showScan = !profile || scanView === view || !!scanning
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (route.page === game) root.current?.scrollIntoView({ block: "start" })
  }, [game, route])
  useEffect(() => {
    const state = useGameStore.getState()
    if (!state[game].loaded) void state.load(game)
  }, [game])
  useEffect(() => {
    if (!loaded || route.page !== game) return
    const refresh = () => {
      void useGameStore.getState().refreshSync(game)
    }
    refresh()
    const timer = setInterval(refresh, 3000)
    return () => clearInterval(timer)
  }, [game, loaded, route.page])
  return (
    <div ref={root} className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold text-xl">{t[game][view]}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
            {!overview && t[game].title}
            {profile && !overview && <UidLine uid={profile.uid} />}
            {profile && !overview && (
              <span className="tabular">
                {importedAt(view === "pulls" ? profile.pullsAt : profile.inventoryAt)}
              </span>
            )}
            {sync && (
              <StatusDot tone={sync.running ? "ok" : "idle"}>
                {sync.running === null ? t.unknown : sync.running ? t.running : t.closed}
              </StatusDot>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {profile && profiles.length > 1 && (
            <LabeledSelect
              label={t.account}
              value={String(profile.uid)}
              options={profiles.map(p => ({
                value: String(p.uid),
                label: shownUid(p.uid, masked),
              }))}
              isDisabled={busy || !!preview}
              onChange={key =>
                useGameStore
                  .getState()
                  .update(game, { uid: Number(key), filters: {}, message: undefined })
              }
            />
          )}
          {canScan && profile && (
            <Button
              variant="secondary"
              isDisabled={busy || !!preview}
              aria-expanded={showScan}
              aria-controls={scanId}
              onPress={() => setScanView(showScan ? undefined : view)}
            >
              <ScanLine aria-hidden size={16} />
              {t.scanTitle(discs ? t.zzz.gear : t[game][view])}
              <ChevronDown
                size={14}
                aria-hidden
                className={cn("mg-fold-arrow", showScan && "rotate-180")}
              />
            </Button>
          )}
          {WINDOWS && game === "zzz" && profile && <GameOverlayToggle />}
          {view === "pulls" && profile && (
            <Button
              variant="secondary"
              isDisabled={busy || !!preview || !profile.pulls.length}
              onPress={() => void useGameStore.getState().exportHistory(game, profile.uid)}
            >
              <FileDown size={16} aria-hidden />
              {text.wishes.exportFile}
            </Button>
          )}
          <Button
            isDisabled={busy || !!preview}
            onPress={() => void useGameStore.getState().pick(game)}
          >
            <FileUp aria-hidden size={16} />
            {t.import}
          </Button>
        </div>
      </div>
      {error && (
        <Notice
          tone="err"
          title={error}
          actions={
            !loaded && (
              <Button size="sm" onPress={() => void useGameStore.getState().load(game)}>
                {t.retry}
              </Button>
            )
          }
        />
      )}
      {message && <Notice tone="ok" title={message} />}
      {syncError && <Notice tone="err" title={syncError} />}
      {WINDOWS && game === "zzz" && profile && <GameOverlayStatus />}
      {overview && <GameSummary key={profile?.uid} game={game} profile={profile} />}
      <SyncStatus game={game} />
      {preview && <GameImport key={`${game}-${preview.ticket}`} game={game} file={preview} />}
      {WINDOWS && (canScan || scanning) && (
        <div id={scanId} hidden={!showScan} className={showScan ? "contents" : undefined}>
          {(discs || scanning) && <DiscScan />}
          {screen && <GameScan key={`${game}-${view}`} game={game} kind={view} />}
        </div>
      )}
      {!loaded && busy && <Notice detail={t.loading} />}
      {profile && (
        <RollReset value={String(profile.uid)}>
          {overview ? (
            <GameOverview profile={profile} game={game} />
          ) : (
            <GameLists game={game} profile={profile} view={view} />
          )}
        </RollReset>
      )}
      {(overview || !profile) && (
        <FileHelp key={profile ? "compact" : "open"} game={game} initial={!profile} />
      )}
      {view === "overview" && profile && (
        <>
          <Button
            className="self-end"
            variant="danger-soft"
            size="sm"
            isDisabled={busy || !!preview}
            onPress={() => setDeleting(profile.uid)}
          >
            <Trash2 size={14} aria-hidden />
            {t.remove}
          </Button>
          <ConfirmDelete
            open={deleting === profile.uid}
            title={t.remove}
            busy={busy}
            onAnswer={remove => {
              setDeleting(null)
              if (remove && deleting === profile.uid)
                void useGameStore.getState().remove(game, deleting)
            }}
          >
            {t.removeHint}
          </ConfirmDelete>
        </>
      )}
    </div>
  )
}

function FileHelp({ game, initial }: { game: Game; initial: boolean }) {
  const [open, setOpen] = useState(initial)
  const id = useId()
  return (
    <Panel className="gap-0 py-3">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] text-left font-semibold text-[15px] transition-colors hover:text-(--accent-text) focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none"
        >
          {t.formats}
          <ChevronDown
            size={16}
            aria-hidden
            className={cn("mg-fold-arrow text-muted", open && "rotate-180")}
          />
        </button>
      </h2>
      <Fold open={open} id={id} className="flex flex-col gap-3 pt-3 pb-1">
        {(["inventory", "history"] as const).map(key => (
          <div key={key} className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
            <span className="w-40 font-medium">{t[key]}</span>
            <span className="min-w-[220px] flex-1 text-muted">
              {key === "inventory" ? t[game].format : t[game].history}
            </span>
          </div>
        ))}
        <p className="border-(--separator) border-t pt-3 text-[12px] text-muted leading-relaxed">
          {t.howToWatch}
        </p>
      </Fold>
    </Panel>
  )
}
