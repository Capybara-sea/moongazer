// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import { lookup } from "@/domain/names"
import { arGate, type ShownNotice } from "@/domain/notices"
import type { TaskRow } from "@/domain/tasks"
import { itemOf, poolOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { noticeImage } from "@/lib/backend/notices"
import { formatDateTime } from "@/lib/format"
import { TaskItem } from "./TaskItem"

const t = text.home.notices

type Props = {
  notice: ShownNotice | null
  /** The to-do rows of the event, ticked from here. */
  rows?: readonly TaskRow[]
  now: number
  editable?: boolean
  onToggle?: (row: TaskRow) => void
  onToggleJudging?: (row: TaskRow) => void
  onClose: () => void
}

/**
 * A wish's or event's notice: its time, what it asks for, its rate-up items,
 * its body by heading with the pictures in it, and the to-do rows it has.
 */
export function NoticeDialog({ notice, onClose, ...rest }: Props) {
  // The last one stays rendered while the dialog fades out.
  const [shown, setShown] = useState(notice)
  if (notice && notice !== shown) setShown(notice)
  return (
    <AlertDialog isOpen={notice !== null} onOpenChange={open => open || onClose()}>
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="max-w-[600px]">
            {shown && <Content notice={shown} {...rest} />}
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {t.close}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

function Content({
  notice,
  rows = [],
  now,
  editable = false,
  onToggle,
  onToggleJudging,
}: Omit<Props, "onClose" | "notice"> & { notice: ShownNotice }) {
  const pool = notice.banner ? poolOf(notice.banner.type) : undefined
  const rank = arGate(notice)
  const sub = [pool && t.wish(text.wishes.pools[pool]), notice.detail].filter(Boolean).join(" · ")
  return (
    <>
      <AlertDialog.Header>
        <div className="flex min-w-0 flex-col gap-1">
          <AlertDialog.Heading>{notice.label}</AlertDialog.Heading>
          {sub && <span className="text-[13px] text-muted">{sub}</span>}
          <span className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span className="tabular">
              {t.period(formatDateTime(notice.start), formatDateTime(notice.end))}
            </span>
            {rank !== undefined && <Tag tone="accent">{t.arTip(rank)}</Tag>}
          </span>
        </div>
      </AlertDialog.Header>
      <AlertDialog.Body className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto text-[13px]">
        {rows.length > 0 && (
          <section className="flex flex-col">
            <h4 className={HEADING}>{t.todo}</h4>
            <ul className="flex flex-col [&>li:first-child]:border-t-0">
              {rows.map(row => (
                <TaskItem
                  key={row.id}
                  row={row}
                  now={now}
                  editable={editable}
                  onToggle={() => onToggle?.(row)}
                  onToggleJudging={() => onToggleJudging?.(row)}
                />
              ))}
            </ul>
          </section>
        )}
        {notice.banner && (
          <section className="flex flex-col gap-2">
            <UpItems title={t.upFive} ids={notice.banner.up5} rarity={5} />
            <UpItems title={t.upFour} ids={notice.banner.up4} rarity={4} />
          </section>
        )}
        {notice.sections.map((section, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: headings can repeat; the order is fixed
          <section key={`${i}:${section.heading}`} className="flex flex-col gap-1">
            {section.heading && <h4 className={HEADING}>{section.heading}</h4>}
            {section.lines.map((line, j) => (
              // Lines can repeat; their order is fixed.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <p key={j} className="break-words leading-[1.6]">
                {line}
              </p>
            ))}
            {section.images.map(file => (
              <img
                key={file}
                src={noticeImage(file)}
                alt=""
                className="max-w-full rounded-[8px]"
                loading="lazy"
              />
            ))}
          </section>
        ))}
      </AlertDialog.Body>
    </>
  )
}

const HEADING = "font-semibold text-[12px] text-muted"

function UpItems({ title, ids, rarity }: { title: string; ids: number[]; rarity: number }) {
  if (ids.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className={HEADING}>{title}</h4>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {ids.map(id => {
          const item = itemOf(id)
          const { name, icon } = item
            ? lookup(item.kind, item.key)
            : { name: String(id), icon: undefined }
          return (
            <span key={id} className="flex items-center gap-2">
              <GameIcon
                icon={icon}
                label={name}
                className={`${iconTone(rarity)} size-9 rounded-[8px] text-[12px]`}
              />
              <span>{name}</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}
