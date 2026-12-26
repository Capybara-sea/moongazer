// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Camera, Disc3, Radio, ScanLine, Sparkles } from "lucide-react"
import { useState } from "react"
import { createRoot } from "react-dom/client"
import { EnhancementCard } from "@/components/loadouts/EnhancementCard"
import { lang, text } from "@/i18n"
import {
  type ArtifactPopup,
  enhancementFrame,
  isArtifactPngButton,
  type OverlayCard,
  requestArtifactPng,
} from "@/lib/backend/enhancement"
import "./index.css"

const root = document.getElementById("root")
if (!root) throw new Error("Missing overlay root")
const view = createRoot(root)
document.documentElement.lang = lang === "en" ? "en" : "zh-CN"

// The space above the W-Engine leaves the list, selected stats, all six
// sockets and the game's action buttons visible to the player and OCR.
function DriveDiscCard({ card }: { card: OverlayCard }) {
  const Icon = card.matched ? Disc3 : ScanLine
  return (
    <section className="pointer-events-none absolute top-[9.4%] right-[4%] flex w-[44%] flex-col gap-[0.12vh] rounded-[1.4vh] border border-border bg-overlay px-[1.25vh] py-[0.32vh] text-[1.35vh] text-foreground leading-[1.14] shadow-lg tabular">
      <div className="flex items-center gap-[0.8vh]">
        <Icon
          aria-hidden
          className={
            card.matched
              ? "size-[1.9vh] shrink-0 text-(--ok)"
              : "size-[1.9vh] shrink-0 text-(--info)"
          }
        />
        <strong className="truncate text-[1.68vh]">{card.title}</strong>
        <span className="truncate text-muted">{card.scope}</span>
        <strong className="ml-auto shrink-0 font-semibold text-(--info)">{card.reference}</strong>
      </div>
      <div className="flex items-baseline justify-between gap-[1vh]">
        <strong className="truncate font-semibold">{card.headline}</strong>
        <span className="truncate">{card.main}</span>
      </div>
      <div className="flex gap-[1.2vh]">
        <span className="truncate">{card.stats.join(" · ")}</span>
        <span className="ml-auto truncate text-muted">{card.note}</span>
      </div>
      {(card.discAdvice || card.rosterFarming) && (
        <div className="flex flex-col gap-[0.12vh] border-(--separator) border-t pt-[0.14vh] text-[1.28vh]">
          {card.discAdvice && (
            <>
              <span className="truncate font-medium text-(--accent-text)">
                {card.discAdvice[0]}
              </span>
              <span className="truncate">{card.discAdvice[1]}</span>
            </>
          )}
          {card.rosterFarming && (
            <span className="truncate font-medium text-(--accent-text)">{card.rosterFarming}</span>
          )}
        </div>
      )}
    </section>
  )
}

function InventoryNotice({ popup }: { popup: ArtifactPopup }) {
  const Icon = popup.kind === "potential" ? Sparkles : Radio
  return (
    <aside
      role="status"
      className="pointer-events-none absolute top-[3%] left-1/2 w-[min(34vw,60vh)] -translate-x-1/2 select-none rounded-[1.3vh] border border-border bg-overlay px-[1.5vh] py-[1vh] text-[1.38vh] text-foreground leading-snug shadow-(--pop-shadow)"
    >
      <div className="flex items-center gap-[0.6em]">
        <Icon aria-hidden className="size-[1.36em] shrink-0 text-(--accent-text)" />
        <strong
          className={popup.kind === "potential" ? "text-[1.14em] text-(--ok)" : "text-[1.14em]"}
        >
          {popup.title}
        </strong>
        {popup.kind !== "test" && (
          <span className="text-[0.9em] text-(--accent-text)">
            {text.loadouts.trackingInventory}
          </span>
        )}
        <span className="tabular ml-auto text-[0.93em] text-muted">{popup.summary}</span>
      </div>
      {popup.detail && <p className="mt-[0.32em] text-balance">{popup.detail}</p>}
    </aside>
  )
}

function Overlay({ card }: { card: OverlayCard }) {
  if (card.target === "zzz") return <DriveDiscCard card={card} />
  if (card.popupOnly) return card.popup ? <InventoryNotice popup={card.popup} /> : null
  const ring = card.matched ? "var(--ok)" : "var(--warn)"
  return (
    <>
      {card.popup && <InventoryNotice popup={card.popup} />}
      {card.marker?.rects.map(rect => (
        <div
          key={rect.join(",")}
          role="img"
          aria-label={card.matched ? text.loadouts.tileConfirmed : text.loadouts.tileCandidate}
          className="pointer-events-none absolute rounded-[1vh]"
          style={{
            left: `${rect[0] * 100}%`,
            top: `${rect[1] * 100}%`,
            width: `${rect[2] * 100}%`,
            height: `${rect[3] * 100}%`,
            boxShadow: `0 0 0 0.15vh var(--on-accent), 0 0 0 0.55vh ${ring}, 0 0 0 0.69vh var(--on-warn)`,
            outline: card.matched ? undefined : "0.2vh dashed var(--on-warn)",
            outlineOffset: "0.25vh",
          }}
        />
      ))}
      {/* save::placement uses these same client-relative edges for the clickable footer area. */}
      <div
        className={
          card.tracking
            ? "absolute right-[44%] bottom-[8%] w-[min(40vw,72vh)]"
            : "absolute right-[min(44vh,32vw)] bottom-[8%] left-[min(58vh,42vw)] mx-auto max-w-[min(40vw,72vh)]"
        }
      >
        <EnhancementCard card={card} inGame />
      </div>
    </>
  )
}

function SavePngButton() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const s = text.loadouts.scanData
  async function save() {
    if (pending) return
    setFailed(false)
    setPending(true)
    try {
      await requestArtifactPng()
    } catch {
      setFailed(true)
    } finally {
      window.setTimeout(() => setPending(false), 1200)
    }
  }
  return (
    <button
      type="button"
      onClick={save}
      disabled={pending}
      title={s.quickHelp}
      className="pointer-events-auto flex h-screen w-screen cursor-pointer items-center justify-center gap-[18vh] whitespace-nowrap rounded-[22vh] text-[44vh] text-muted leading-none transition-colors hover:bg-surface-secondary hover:text-(--accent-text) active:bg-(--accent-soft) disabled:cursor-default"
    >
      <Camera className="size-[49vh] shrink-0" />
      {failed ? s.retry : pending ? s.saving : s.save}
    </button>
  )
}

let previous = ""
async function refresh(waitForChange = false) {
  try {
    const card = await enhancementFrame(waitForChange)
    const next = JSON.stringify(card)
    if (previous !== next) {
      previous = next
      view.render(card && <Overlay card={card} />)
    }
    if (card) {
      void refresh(true)
      return
    }
  } catch {
    // Never leave a stale recommendation visible after an IPC failure.
    previous = ""
    view.render(null)
  }
  window.setTimeout(() => void refresh(), 250)
}
if (isArtifactPngButton()) view.render(<SavePngButton />)
else void refresh()
