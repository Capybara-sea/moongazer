// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { LockKeyhole } from "lucide-react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import { type GameItem, itemName } from "@/domain/gameCatalog"
import type { DisplayRow } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { agentName, percent, value } from "./discAdvice"

function tier(quality?: string) {
  if (quality === "S") return 5
  if (quality === "A") return 4
  if (quality === "B") return 3
  return quality ? Number(quality.replace("★", "")) : undefined
}

export function ItemArt({ item, className }: { item: GameItem; className: string }) {
  return (
    <span aria-hidden className="contents">
      <GameIcon
        label={item.title}
        icon={item.icon}
        placeholder={!item.icon ? "?" : undefined}
        className={cn(
          iconTone(tier(item.quality)),
          item.portrait ? "rounded-full" : "rounded-[12px] [&_img]:object-contain",
          className,
        )}
      />
    </span>
  )
}

export function Quality({ value }: { value?: string }) {
  if (!value) return null
  const rank = tier(value)
  const tone = rank === 5 ? "gold" : rank === 4 ? "purple" : rank === 3 ? "accent" : "default"
  return (
    <Tag tone={tone} className="font-semibold tabular">
      {value}
    </Tag>
  )
}

function Lock({ locked }: { locked?: boolean }) {
  return locked ? (
    <LockKeyhole className="shrink-0 text-muted" size={14} aria-label={text.games.locked} />
  ) : null
}

function Rating({ rating, strategy }: Pick<DisplayRow, "rating" | "strategy">) {
  if (rating === undefined) return null
  const t = text.games.discs
  if (!rating) return <Tag className="self-start">{t.result.unrated}</Tag>
  const score = rating.selected ?? rating.best
  const upgrade = strategy?.upgrade
  const low = rating.verdict === "low"
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted tabular">
      <span>
        {t.projected}{" "}
        <strong className="font-semibold text-foreground">{score.score.toFixed(2)}</strong>
      </span>
      <span>{itemName("zzz", "characters", score.agent)}</span>
      <span>{t.equivalentCrit(score.equivalentCrit.toFixed(2))}</span>
      {strategy ? (
        <Tag tone={strategy.decision === "discard" ? "warn" : upgrade?.gain ? "ok" : "default"}>
          {strategy.decision
            ? t[strategy.decision]
            : rating.verdict === "protected"
              ? t.result.protected
              : upgrade?.gain
                ? t.enhancing
                : t.retain}
        </Tag>
      ) : (
        <Tag tone={low ? "warn" : rating.verdict === "keep" ? "ok" : "default"}>
          {t.result[rating.verdict]}
        </Tag>
      )}
      {upgrade && (
        <div className="flex basis-full flex-col gap-1 border-(--separator) border-t pt-1.5 leading-snug">
          <strong className="font-semibold text-(--accent-text)">
            {agentName(upgrade.agent)} · {t.gain(value(upgrade.gain))} ·{" "}
            {t.chance(percent(upgrade.chance))}
          </strong>
          <span>
            {t.rare(percent(upgrade.rare))} ·{" "}
            {t.topRarity(formatNumber(Math.round(upgrade.ceiling)), upgrade.k.toFixed(3))}
          </span>
        </div>
      )}
      {!strategy && (low || rating.verdict === "review") && (
        <div className="basis-full">
          {t.potential} {rating.maxRolls.toFixed(2)} · {t.alternatives(rating.replacements)}
        </div>
      )}
    </div>
  )
}

export function InventoryCard({ row }: { row: DisplayRow }) {
  const card = row.card
  if (!card) return null
  return (
    <article className="glass flex min-w-0 flex-col gap-3 rounded-[14px] border border-border bg-surface p-3.5">
      <div className="flex items-center gap-3">
        <ItemArt item={row} className="size-[52px] text-[20px]" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="font-semibold text-[15px] leading-[1.3] wrap-anywhere">{row.title}</h2>
          <Quality value={row.quality} />
        </div>
        <Lock locked={row.locked} />
      </div>
      <Rating rating={row.rating} strategy={row.strategy} />
      <dl
        className={cn(
          "grid gap-1.5",
          row.slot
            ? "grid-cols-[minmax(68px,1fr)_2fr]"
            : "grid-flow-col auto-cols-[minmax(min-content,1fr)]",
        )}
      >
        {card.fields.map(field => (
          <div
            key={field.label}
            className="glass-inset flex flex-col justify-between gap-0.5 rounded-[12px] bg-surface-secondary px-2 py-1.5"
          >
            <dt className="text-[11px] text-muted leading-[1.35] wrap-break-word">{field.label}</dt>
            <dd className="font-semibold text-[14px] tabular leading-snug wrap-anywhere">
              {field.value}
            </dd>
          </div>
        ))}
      </dl>
      {card.notes && card.notes.length > 0 && (
        <div
          className={cn(
            "grid gap-x-2 gap-y-1.5 text-[12px] text-muted tabular",
            row.portrait ? "grid-cols-[repeat(auto-fit,minmax(75px,1fr))]" : "grid-cols-2",
          )}
        >
          {card.notes.map(note => (
            <span key={note} className="wrap-anywhere">
              {note}
            </span>
          ))}
        </div>
      )}
      {(card.owner || !!card.weapons?.length) && (
        <div className="mt-auto flex flex-col gap-1.5 border-(--separator) border-t pt-2.5 text-[12px]">
          {card.owner && (
            <div className="flex min-h-6 items-center gap-2">
              {card.owner.portrait && (
                <>
                  <ItemArt item={card.owner} className="size-6" />
                  <span className="flex-none text-muted">{text.games.owner}</span>
                </>
              )}
              <span className={cn("wrap-anywhere", !card.owner.portrait && "text-muted")}>
                {card.owner.title}
              </span>
            </div>
          )}
          {card.weapons?.map(weapon => (
            <div key={weapon.title} className="flex items-center gap-2">
              <ItemArt item={weapon} className="size-6 rounded-[6px]" />
              <span className="wrap-anywhere">{weapon.title}</span>
              <Quality value={weapon.quality} />
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

export function Row({ row }: { row: DisplayRow }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5 text-[13px]">
      <div className="flex min-w-0 flex-[1_1_200px] items-center gap-2.5">
        <ItemArt item={row} className={cn("size-9", !row.portrait && "rounded-[9px]")} />
        <span className="font-medium wrap-anywhere">{row.title}</span>
        <Quality value={row.quality} />
        <Lock locked={row.locked} />
      </div>
      <div
        className={cn(
          "flex flex-wrap gap-x-5 gap-y-1.5 text-muted tabular",
          row.banner ? "flex-[1_1_280px] justify-between" : "flex-[3_1_350px]",
        )}
      >
        {row.details.map(v => (
          <span key={v} className="wrap-anywhere">
            {v}
          </span>
        ))}
        <Rating rating={row.rating} strategy={row.strategy} />
      </div>
    </div>
  )
}
