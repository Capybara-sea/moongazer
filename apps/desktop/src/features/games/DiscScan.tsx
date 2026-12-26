// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ScanLine } from "lucide-react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import { text } from "@/i18n"
import { useGameStore } from "@/stores/gameStore"

const t = text.games

export function DiscScan() {
  const { scanning, busy, preview } = useGameStore(s => s.zzz)
  return (
    <Panel>
      <CardHeader title={t.scanDiscs}>
        {scanning ? (
          <Button variant="danger-soft" onPress={() => void useGameStore.getState().cancelDiscs()}>
            {t.cancelScan}
          </Button>
        ) : (
          <Button
            variant="secondary"
            isDisabled={busy || !!preview}
            onPress={() => void useGameStore.getState().scanDiscs()}
          >
            <ScanLine size={16} aria-hidden />
            {t.startDiscs}
          </Button>
        )}
      </CardHeader>
      <p className="text-[13px] text-muted" role="status">
        {scanning ? t.scanningDiscs : t.discHint}
      </p>
    </Panel>
  )
}
