// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { Sparkles, X } from "lucide-react"
import { useState } from "react"
import { RADIANCE_LIMIT } from "@/domain/wishes"
import { text } from "@/i18n"
import type { presentRadiance } from "./archivePresentation"

export function RadianceBadge({ value }: { value: ReturnType<typeof presentRadiance> }) {
  const t = text.wishes.archive
  const title = text.wishes.tags.radiance
  const [open, setOpen] = useState(false)
  const count = value.counter === undefined ? undefined : `${value.counter}/${RADIANCE_LIMIT}`
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button
        size="sm"
        variant="ghost"
        className="pool-head-tag"
        data-tone="gold"
        aria-label={`${title} · ${count ?? t.pending}`}
      >
        <Sparkles aria-hidden size={13} />
        <span>{title}</span>
        <b>{count ?? `· ${t.pending}`}</b>
      </Button>
      <Popover.Content
        placement="bottom end"
        offset={6}
        className="pop w-[304px] max-w-[calc(100vw-24px)]"
      >
        <Popover.Dialog aria-label={title} className="pop-pad text-[13px] outline-none">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">{title}</h3>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label={text.wishes.full.close}
              onPress={() => setOpen(false)}
            >
              <X aria-hidden size={14} />
            </Button>
          </div>
          <dl className="grid grid-cols-3 gap-1.5">
            {[
              [t.counter, count ?? t.unknown],
              [
                t.guarantee,
                value.guaranteed === undefined
                  ? t.unknown
                  : value.guaranteed
                    ? t.guaranteeYes
                    : t.guaranteeNo,
              ],
              [t.nextFive, value.chance === undefined ? t.unknown : `${value.chance * 100}%`],
            ].map(([label, content]) => (
              <div key={label} className="rounded-[7px] bg-surface-secondary p-1.5">
                <dt className="whitespace-nowrap text-[11px] text-muted">
                  {label === t.nextFive ? (
                    <>
                      <span aria-hidden>{label}</span>
                      <span className="sr-only">{t.nextMeaning}</span>
                    </>
                  ) : (
                    label
                  )}
                </dt>
                <dd className="mt-1 font-semibold tabular">{content}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted">{t.estimateNote}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
