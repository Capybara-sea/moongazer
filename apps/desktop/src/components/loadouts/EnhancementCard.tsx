// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CheckCircle2, CircleAlert, Gem, ScanLine, Sparkles } from "lucide-react"
import { text } from "@/i18n"
import type { OverlayCard, OverlayScores } from "@/lib/backend/enhancement"
import { cn } from "@/lib/cn"
import { EnhancementEquipment } from "./EnhancementEquipment"
import { SalvagePanel } from "./SalvageTable"
import { UpgradeProgress } from "./UpgradeProgress"

const t = text.loadouts

const columns = "grid grid-cols-[20%_16%_21%_20%_23%] items-center px-[1.6cqw] text-right"

type Props = { label: string; scores?: OverlayScores; selected?: boolean }

function ScoreRow({ label, scores, selected }: Props) {
  return (
    <div
      className={cn(
        columns,
        "py-[1.25cqw] font-medium text-[4.2cqw]",
        selected && "rounded-[1.8cqw] bg-(--accent-soft) shadow-[inset_0.75cqw_0_var(--accent)]",
      )}
    >
      <span
        className={cn(
          "text-left font-semibold text-[3.65cqw]",
          selected && "pl-[0.5cqw] text-(--accent-text)",
        )}
      >
        {label}
      </span>
      <strong
        className={cn(
          "font-semibold text-[4.9cqw]",
          selected && "text-[5.8cqw] text-(--accent-text)",
        )}
      >
        {scores?.current ?? "—"}
      </strong>
      <span>{scores?.expected ?? "—"}</span>
      <span>{scores?.chance ?? "—"}</span>
      <strong
        className={cn("font-semibold text-[5.8cqw]", scores?.gain.startsWith("+") && "text-(--ok)")}
      >
        {scores?.gain ?? "—"}
      </strong>
    </div>
  )
}

function Comparison({ card }: { card: OverlayCard }) {
  const picked = card.selection
  const inSlot = card.equipped?.some(row => row.active)
  const warning = picked?.preview || picked?.status === t.overlayWrongSet
  if (!card.stats.length && !picked && !inSlot) return null
  return (
    <div>
      <div className={cn(columns, "pb-[0.6cqw] text-balance text-[3.5cqw] text-muted")}>
        <span />
        <span>{t.overlayScore}</span>
        <span>{t.expected}</span>
        <span>{t.overlayChance}</span>
        <span>{t.overlayGain}</span>
      </div>
      {!!card.stats.length && (
        <ScoreRow label={card.gain === "0" ? t.overlayBackup : t.overlayTarget} scores={card} />
      )}
      {(picked || inSlot) && (
        <>
          <ScoreRow
            label={picked?.preview ? t.overlayPossible : t.overlaySelection}
            scores={picked}
            selected
          />
          <div className="mt-[1.6cqw] flex min-h-[9cqw] items-center justify-between gap-[1.2cqw] px-[1cqw] text-[3.5cqw]">
            {picked && (
              <>
                <div className="min-w-0 text-muted">
                  <div className="truncate font-semibold text-[3.9cqw] text-foreground">
                    {picked.name}
                  </div>
                  {picked.reference && picked.reference !== card.reference && (
                    <div className="truncate">{picked.reference}</div>
                  )}
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-[1cqw] rounded-[1.5cqw] px-[1.7cqw] py-[1.2cqw] font-semibold text-[3.8cqw] text-(--accent-text)",
                    picked.highest && "bg-(--success-soft) text-(--ok)",
                    warning && "bg-(--warning-soft) text-(--warn)",
                  )}
                >
                  {picked.highest && <CheckCircle2 className="size-[4.1cqw]" />}
                  {warning && <CircleAlert className="size-[4.1cqw]" />}
                  {picked.status}
                </span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Recommendation({ card }: { card: OverlayCard }) {
  return (
    <div className="glass-inset flex flex-1 flex-col justify-evenly gap-[1.4cqw] rounded-[2.7cqw] bg-surface-secondary px-[2.8cqw] py-[2.3cqw]">
      <div className="flex items-center justify-between gap-[1.5cqw]">
        <span className="flex items-center gap-[1.2cqw] font-semibold text-[4cqw] text-(--accent-text)">
          {!!card.stats.length && <Sparkles className="size-[4.3cqw] shrink-0" />}
          {card.title}
        </span>
        <span className="text-right text-[3.45cqw] text-muted">{card.reference}</span>
      </div>
      <h3 className="text-balance font-semibold text-[5.6cqw]">{card.headline}</h3>
      {card.main && <p className="text-balance break-keep text-[3.85cqw]">{card.main}</p>}
      {!!card.stats.length && (
        <div className="grid grid-cols-2 gap-x-[4cqw] gap-y-[1.3cqw] border-separator border-t pt-[2cqw] text-[3.65cqw] text-muted">
          {card.stats.map(stat => {
            const value = stat.lastIndexOf(" +")
            return value < 0 ? (
              <span key={stat}>{stat}</span>
            ) : (
              <div key={stat} className="flex items-baseline justify-between gap-[0.6cqw]">
                <span className="text-balance break-keep">{stat.slice(0, value)}</span>
                <strong className="shrink-0 font-semibold text-[4cqw] text-foreground">
                  {stat.slice(value)}
                </strong>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function EnhancementCard({ card, inGame = false }: { card: OverlayCard; inGame?: boolean }) {
  const Icon = card.matched ? CheckCircle2 : ScanLine
  if (card.salvage) return <SalvagePanel card={card} inGame={inGame} />
  return (
    <section className="pointer-events-none w-full select-none [container-type:inline-size]">
      <div
        className={cn(
          "glass tabular flex flex-col border border-border bg-overlay shadow-(--pop-shadow)",
          inGame
            ? "gap-[1.25cqw] rounded-[2cqw] px-[1.9cqw] pt-[1.25cqw] pb-[0.75cqw] text-[2cqw]"
            : "gap-[2cqw] rounded-[4cqw] p-[3.5cqw] text-[3.2cqw]",
          "leading-[1.2]",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-[0.7em]",
            inGame && "border-separator border-b pb-[0.9cqw]",
          )}
        >
          <Gem
            className={cn(
              "shrink-0 text-(--accent-text)",
              inGame ? "size-[2em] rounded-[0.6em] bg-(--accent-soft) p-[0.4em]" : "size-[1.25em]",
            )}
          />
          <h2 className="line-clamp-2 min-w-0 flex-1 text-balance font-semibold text-[1.26em]">
            {card.scope}
          </h2>
          <span
            className={cn(
              "flex shrink-0 items-center gap-[0.33em] text-[0.94em]",
              inGame && "rounded-full px-[0.76em] py-[0.39em]",
              inGame && (card.live ? "bg-(--success-soft)" : "bg-(--warning-soft)"),
              card.live ? "text-(--ok)" : "text-(--warn)",
            )}
          >
            <span className="size-[0.53em] rounded-full bg-current" />
            {[
              card.tracking && (card.synced ? t.trackingInventory : t.trackingScreen),
              card.live ? t.overlayLive : t.overlaySnapshot,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {card.tracking ? (
          <UpgradeProgress card={card} inGame={inGame} />
        ) : inGame && !card.equipped ? (
          <div className="glass-inset flex items-center gap-[1.5cqw] rounded-[1.3cqw] bg-surface-secondary px-[1.25cqw] py-[1cqw]">
            <span className="shrink-0 font-semibold text-(--accent-text)">{card.title}</span>
            <h3 className="shrink-0 font-semibold text-[2.35cqw]">{card.headline}</h3>
            <p className="text-[1.8cqw] text-muted">{card.main}</p>
          </div>
        ) : (
          // Size text and rows against each column, independent of the full game overlay width.
          <div
            className={
              inGame
                ? "grid min-h-[41cqw] grid-cols-2 gap-[2.2cqw] *:[container-type:inline-size] [&:lang(en)]:min-h-[45.5cqw]"
                : "contents"
            }
          >
            {card.equipped && (
              <EnhancementEquipment slots={card.equipped} farming={card.farming} inGame={inGame} />
            )}
            <div className={inGame ? "flex flex-col gap-[1.45cqw]" : "contents"}>
              <Recommendation card={card} />
              <Comparison card={card} />
            </div>
          </div>
        )}
        {(inGame || card.note || card.equipped) && (
          <footer
            className={cn(
              "flex items-center gap-[0.45em] border-separator border-t",
              // Only the small Save PNG window accepts mouse input. Keep its space clear.
              inGame
                ? "min-h-[max(4.25cqw,24px)] pt-[0.55cqw] pr-[max(12cqw,78px)] text-[1.85cqw]"
                : "min-h-[9.2cqw] pt-[1.7cqw] text-[3cqw]",
              card.matched ? "text-(--ok)" : "text-muted",
            )}
          >
            {card.note && <Icon className="size-[1.16em] shrink-0" />}
            <span>{card.note}</span>
          </footer>
        )}
      </div>
    </section>
  )
}
