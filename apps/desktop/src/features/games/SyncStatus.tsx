// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { StatusDot } from "@/components/StatusDot"
import { text } from "@/i18n"
import type { Game } from "@/lib/backend/games"
import { shownUid } from "@/lib/format"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useGameStore } from "@/stores/gameStore"

const t = text.games

export function SyncStatus({ game }: { game: Game }) {
  const { sync, syncError, busy, preview } = useGameStore(s => s[game])
  const masked = useAppearanceStore(s => s.maskUid)
  return (
    <>
      {sync?.uid != null && !syncError && (
        <div className="glass flex flex-wrap items-center gap-3 rounded-[16px] border border-border bg-surface px-5 py-3">
          <StatusDot
            tone={sync.phase === "updated" ? "ok" : sync.phase === "watching" ? "idle" : "warn"}
          >
            {t.watch}
          </StatusDot>
          <span className="text-[12px] text-muted tabular">
            {text.account.uid} {shownUid(sync.uid, masked)}
          </span>
          <span className="min-w-[180px] flex-1 text-[13px]" role="status">
            {t.sync[sync.phase]}
          </span>
          <Button
            variant="tertiary"
            size="sm"
            isDisabled={busy || !!preview}
            onPress={() => void useGameStore.getState().stop(game)}
          >
            {t.stop}
          </Button>
        </div>
      )}
    </>
  )
}
