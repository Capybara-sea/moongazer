// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { PanelsTopLeft, ScanLine } from "lucide-react"
import { EnhancementCard } from "@/components/loadouts/EnhancementCard"
import { CharacterPicker } from "@/components/loadouts/Gear"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { useOverlayAccount } from "./EnhancementOverlay"
import { ScanTools } from "./ScanTools"
import { stopCheck } from "./tileCheck"

const t = text.loadouts
const state = useLoadoutStore.getState

export function OverlayToggle() {
  const overlay = useLoadoutStore(s => s.overlay)
  const ready = useLoadoutStore(s => s.ready)
  return (
    <Button
      variant={overlay ? "outline" : "primary"}
      className="btn-s text-[13px]"
      isDisabled={!ready}
      onPress={() => {
        stopCheck()
        state().toggleOverlay()
      }}
    >
      <PanelsTopLeft className="size-4" />
      {overlay ? t.overlayOff : t.overlayOn}
    </Button>
  )
}

export function OverlayPreview({ account }: { account: Account }) {
  const overlay = useLoadoutStore(s => s.overlay)
  const pinned = useLoadoutStore(s => s.overlayCharacter)
  const detected = useLoadoutStore(s => s.scanReport?.character)
  const character = pinned || detected
  const card = useLoadoutStore(s => s.overlayCard)
  const error = useLoadoutStore(s => s.overlayError)
  const { loginAt } = useOverlayAccount()
  const request = useLoadoutStore(s => s.tileCheck)
  const takingShot = useLoadoutStore(s => !!s.shotRequest)
  const result = useLoadoutStore(s => s.tileResult)
  if (!overlay) return error && <Notice title={error} tone="warn" />
  return (
    <Panel className="flex-row flex-wrap items-center gap-5">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col items-start gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold text-[15px]">{t.overlayPreview}</h2>
          <CharacterPicker
            label={t.overlayScope}
            prompt={t.overlayAuto}
            characters={account.characters}
            value={pinned}
            onChange={overlayCharacter => {
              stopCheck()
              state().filter(
                overlayCharacter
                  ? { overlayCharacter, character: overlayCharacter, review: undefined }
                  : { overlayCharacter },
              )
            }}
          />
        </div>
        <p className="text-[13px] leading-relaxed">{t.overlayHelp}</p>
        <p className="text-[12px] leading-relaxed text-muted">
          {t.overlayRule} {t.overlayScopeHint}
        </p>
        <p className="text-[12px] leading-relaxed text-muted">{t.farmHint}</p>
        <div className="flex flex-wrap items-center gap-3">
          {character && account.characters.some(c => c.key === character) && (
            <Button
              variant="outline"
              className="btn-s text-[13px]"
              onPress={() =>
                state().filter({
                  view: "character",
                  character,
                  objective: "bySets",
                  review: undefined,
                })
              }
            >
              {t.searchBestDamage}
            </Button>
          )}
          <Button
            className="btn-s text-[13px]"
            variant="outline"
            isDisabled={takingShot || (!request && loginAt === null)}
            onPress={() => {
              if (request) stopCheck(t.tileStopped)
              else if (loginAt !== null) {
                state().filter({
                  tileCheck: { expires: Date.now() + 20000 },
                  tileResult: undefined,
                })
              }
            }}
          >
            <ScanLine className="size-4" />
            {request ? t.stop : t.tileCheck}
          </Button>
          <span role="status" className="text-[13px] text-(--info)">
            {request ? (request.running ? t.tileChecking : t.tileWaiting) : result}
          </span>
        </div>
        <p className="text-[12px] leading-relaxed text-muted">{t.tileHelp}</p>
        {card && !card.live && <p className="text-[13px] text-(--warn)">{t.overlayStale}</p>}
        {error && (
          <p role="alert" className="text-[13px] text-(--warn)">
            {error}
          </p>
        )}
      </div>
      {card && (
        <div className="w-[424px] max-w-full">
          <EnhancementCard card={card} />
        </div>
      )}
      <ScanTools />
    </Panel>
  )
}
