// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Tip } from "@/components/Tip"
import { isUnknown, unknownSlot } from "@/domain/customCharacter"
import { type Card, isWeaponGoal } from "@/domain/plan"
import { type DomainDay, openGroup, openOn } from "@/domain/planner"
import { type ResinEstimate, resinDays } from "@/domain/resinEstimate"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatMonthDay, formatTime } from "@/lib/format"
import { ResinAmount } from "./ResinAmount"

const t = text.planner
type Words = typeof t.status | typeof t.compactStatus

/** A card's status; none while only materials not known yet are left to tell. */
export function cardStatus(
  card: Card,
  words: Words = t.status,
): { label: string; tone: string } | undefined {
  const unknown = card.lines.some(line => isUnknown(line.key))
  const short = card.lines.filter(line => !isUnknown(line.key) && line.have < line.need).length
  const [step] = card.steps
  if (card.off) return { label: words.off, tone: "text-muted" }
  if (card.done) return { label: words.done, tone: "text-(--ok)" }
  if (short === 0 && !unknown) return { label: words.complete, tone: "text-(--ok)" }
  if (step) return { label: words[step.kind], tone: "text-(--accent-text)" }
  if (short > 0) return { label: words.short(short), tone: "text-(--err)" }
  return undefined
}

/** The days a card's resin takes, in short and as said on hover; none when it takes none. */
export function resinNote(resin: ResinEstimate | undefined) {
  if (!resin || resin.resin === 0) return undefined
  const { days, weeks } = resinDays(resin, Date.now())
  return {
    days,
    tip: [t.resin.days(days, weeks), t.resin.cardNote].join("\n"),
  }
}

type Props = { card: Card; day: DomainDay; resin?: ResinEstimate }

/**
 * A card's last row: what getting its materials takes, the days its domain
 * ones drop and the resin, then at the right how it stands.
 */
export function CardFooter({ card, day, resin }: Props) {
  const groups = new Set(
    card.lines.flatMap(line => {
      const group = openGroup(line.key)
      return group === undefined || line.have >= line.need ? [] : [group]
    }),
  )
  const what = isWeaponGoal(card.goal) ? t.weaponMaterials : t.books
  const today = [...groups].some(group => openOn(group, day))
  const days =
    groups.size === 0
      ? undefined
      : today
        ? t.openToday(what)
        : [...groups].map(group => t.openOn(what, group)).join(" · ")
  const unknown = card.lines.filter(line => isUnknown(line.key))
  // The domain materials decide the days; a custom weapon's are its slot "weapon".
  const daysUnknown = unknown.some(line => {
    const slot = unknownSlot(line.key)
    return slot?.of === "weapon" ? slot.slot === "weapon" : slot?.slot === "book"
  })
  const status = cardStatus(card)
  const note = resinNote(resin)
  // At the card's bottom, level with the footers of the cards beside it.
  return (
    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-border border-t pt-2.5 text-[12px]">
      {daysUnknown ? (
        <span className="text-muted">{t.daysUnknown(what)}</span>
      ) : (
        days && (
          <Tip
            content={
              day.allOpen === undefined
                ? undefined
                : t.abundanceUntil(`${formatMonthDay(day.allOpen)} ${formatTime(day.allOpen)}`)
            }
            className={today ? "text-(--accent-text)" : "text-muted"}
          >
            {days}
          </Tip>
        )
      )}
      {resin && note && (
        <Tip content={note.tip}>
          <ResinAmount amount={resin.resin} days={note.days} />
        </Tip>
      )}
      {/* Wraps under the rest as one where a long text leaves no room beside it. */}
      <span className="ml-auto flex items-center gap-2.5">
        {unknown.length > 0 && <span className="text-muted">{t.unknownKinds(unknown.length)}</span>}
        {status && <span className={cn("font-semibold", status.tone)}>{status.label}</span>}
      </span>
    </div>
  )
}
