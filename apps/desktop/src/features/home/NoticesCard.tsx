// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Circle, CircleCheck } from "lucide-react"
import { type PointerEvent, useLayoutEffect, useRef, useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { serverDate, serverDay, serverZone, type Zone } from "@/domain/gameTime"
import { lookup } from "@/domain/names"
import {
  arGate,
  followedBy,
  type ShownNotice,
  shownNotices,
  startFits,
  timelineDays,
  timelineRows,
} from "@/domain/notices"
import type { TaskRow } from "@/domain/tasks"
import { itemOf, poolOf } from "@/domain/wishes"
import { NoticeDialog } from "@/features/tasks/NoticeDialog"
import { formatCountdown } from "@/features/tasks/taskText"
import { type TaskBoard, useTaskBoard } from "@/features/tasks/useTaskBoard"
import { text } from "@/i18n"
import { noticeImage } from "@/lib/backend/notices"
import { cn } from "@/lib/cn"
import { formatDateTime, formatTime } from "@/lib/format"
import { useNoticeStore, useNotices } from "@/stores/noticeStore"

const t = text.home.notices
const DAY = 86_400_000
const DAY_WIDTH = 40
const AXIS_HEIGHT = 56
const BAR_HEIGHT = 30
const ROW_GAP = 10
/** A chronicled wish's five-stars past this many are left out of its bar. */
const MAX_FIVES = 6

type CardProps = { uid: number | null; now: number; account: Account | undefined }

/**
 * The wishes and events the game's announcement board lists, on a timeline of
 * days with a line at now; a bar opens its notice. Events on the account's
 * to-do say whether they are done. Read when the home page shows, and again
 * every few hours.
 */
export function NoticesCard({ uid, now, account }: CardProps) {
  const notices = useNotices(uid)
  const fetchedAt = useNoticeStore(s => s.fetchedAt)
  const failed = useNoticeStore(s => s.failed)
  const shown = shownNotices(notices, now)
  const zone = serverZone(uid)
  return (
    <Panel aria-label={t.title} className="min-w-0 gap-2">
      <CardHeader title={t.title}>
        {fetchedAt !== null && (
          <Tip content={t.source} className="tabular text-[12px] text-muted">
            {failed ? t.stale(formatDateTime(fetchedAt)) : t.readAt(formatDateTime(fetchedAt))}
          </Tip>
        )}
      </CardHeader>
      {shown.length === 0 ? (
        <EmptyLine>{fetchedAt === null ? (failed ? t.failed : t.reading) : t.none}</EmptyLine>
      ) : account ? (
        <BoardTimeline notices={shown} now={now} zone={zone} account={account} uid={uid} />
      ) : (
        <Timeline notices={shown} now={now} zone={zone} board={null} />
      )}
    </Panel>
  )
}

const x = (ms: number, from: number) => ((ms - from) / DAY) * DAY_WIDTH

type BoardProps = {
  notices: ShownNotice[]
  now: number
  zone: Zone
  account: Account
  uid: number | null
}

function BoardTimeline({ account, uid, ...rest }: BoardProps) {
  const board = useTaskBoard(account, uid, rest.now)
  return <Timeline {...rest} board={board} />
}

type TimelineProps = { notices: ShownNotice[]; now: number; zone: Zone; board: TaskBoard | null }

/** The to-do rows of an event's notice. */
const rowsOf = (board: TaskBoard | null, id: number | null) =>
  board?.rows.filter(r => r.kind === "event" && r.notice?.id === id) ?? []

function Timeline({ notices, now, zone, board }: TimelineProps) {
  const [opened, setOpened] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const { from, days } = timelineDays(notices, now, zone)
  const rows = timelineRows(notices)
  const nowX = x(now, from)
  // Opens with a few days before now in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on the first layout
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = nowX - 3 * DAY_WIDTH
  }, [])
  const { dragged, ...dragToScroll } = useDragToScroll(scroller)
  const height = AXIS_HEIGHT + rows.length * (BAR_HEIGHT + ROW_GAP)
  return (
    <>
      <div
        ref={scroller}
        {...dragToScroll}
        className="-mx-1 cursor-grab select-none overflow-x-auto px-1 pb-2 active:cursor-grabbing"
      >
        <div className="relative" style={{ width: days * DAY_WIDTH, height }}>
          {Array.from({ length: days }, (_, i) => {
            const date = serverDate(from + i * DAY, zone)
            const { weekday } = date
            return (
              <div
                key={date.day + date.month * 100}
                className="absolute top-0 bottom-0"
                style={{ left: i * DAY_WIDTH, width: DAY_WIDTH }}
              >
                <span
                  className={cn(
                    "absolute inset-x-0 top-[22px] text-center text-[11px] text-muted",
                    weekday >= 5 && "text-foreground/70",
                  )}
                >
                  {t.weekdays[weekday]}
                </span>
                <span
                  className={cn(
                    "tabular absolute inset-x-0 top-[36px] text-center text-[12px]",
                    serverDay(from + i * DAY, zone) === serverDay(now, zone) &&
                      "font-semibold text-accent",
                  )}
                >
                  {date.day}
                </span>
                <span
                  aria-hidden
                  className="absolute top-[56px] bottom-0 left-0 w-px bg-(--separator)"
                />
              </div>
            )
          })}
          {months(from, days, zone).map(m => (
            <div
              key={m.first}
              className="absolute top-0 h-[18px] border-(--separator) border-l pr-2"
              style={{ left: m.first * DAY_WIDTH, width: m.count * DAY_WIDTH }}
            >
              <span className="sticky left-0 inline-block whitespace-nowrap px-2 font-semibold text-[12px] text-accent leading-[18px]">
                {t.month(m.month)}
              </span>
            </div>
          ))}
          {rows.map((row, r) =>
            row.map((notice, i) => (
              <TimelineBar
                key={notice.id}
                notice={notice}
                prev={row[i - 1]}
                next={row[i + 1]}
                now={now}
                left={x(notice.start, from)}
                width={x(notice.end, from) - x(notice.start, from)}
                top={AXIS_HEIGHT + r * (BAR_HEIGHT + ROW_GAP)}
                rows={rowsOf(board, notice.id)}
                onOpen={click => (click && dragged()) || setOpened(notice.id)}
              />
            )),
          )}
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-0 w-px bg-accent"
            style={{ left: nowX, top: AXIS_HEIGHT - 4 }}
          />
          <span
            className="tabular -translate-x-1/2 absolute rounded-full bg-accent px-1.5 font-semibold text-[11px] text-accent-foreground"
            style={{ left: nowX, top: -2 }}
          >
            {formatTime(now)}
          </span>
        </div>
      </div>
      <NoticeDialog
        notice={notices.find(n => n.id === opened) ?? null}
        rows={rowsOf(board, opened)}
        now={now}
        editable={board?.editable}
        onToggle={row => board?.toggle(row)}
        onToggleJudging={row => board?.toggleJudging(row)}
        onClose={() => setOpened(null)}
      />
    </>
  )
}

/** Past this many pixels a press is a drag, and opens nothing. */
const DRAG = 4

/**
 * Dragging with the mouse moves the timeline sideways, as its scroll bar
 * does; `dragged` says whether the last press moved it.
 */
function useDragToScroll(scroller: React.RefObject<HTMLDivElement | null>) {
  const from = useRef<{ x: number; left: number } | null>(null)
  const moved = useRef(false)
  return {
    dragged: () => moved.current,
    onPointerDown: (e: PointerEvent) => {
      moved.current = false
      if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return
      from.current = { x: e.clientX, left: scroller.current.scrollLeft }
    },
    onPointerMove: (e: PointerEvent) => {
      const start = from.current
      if (!start || !scroller.current) return
      // No button held: it was released where the timeline did not hear it, such as outside it
      // before the drag was captured. The drag ends here.
      if (e.buttons === 0) {
        from.current = null
        if (scroller.current.hasPointerCapture(e.pointerId)) {
          scroller.current.releasePointerCapture(e.pointerId)
        }
        return
      }
      if (!moved.current && Math.abs(e.clientX - start.x) > DRAG) {
        moved.current = true
        // Captured only once it is a drag, so a click still reaches the bar.
        scroller.current.setPointerCapture(e.pointerId)
      }
      if (moved.current) scroller.current.scrollLeft = start.left - (e.clientX - start.x)
    },
    onPointerUp: () => {
      from.current = null
    },
    onPointerCancel: () => {
      from.current = null
    },
  }
}

/** The months the days fall in: each one's first day, by index, and how many of its days are shown. */
function months(from: number, days: number, zone: Zone) {
  const out: { month: number; first: number; count: number }[] = []
  for (let i = 0; i < days; i++) {
    const { month } = serverDate(from + i * DAY, zone)
    const last = out.at(-1)
    if (last?.month === month) last.count++
    else out.push({ month, first: i, count: 1 })
  }
  return out
}

type BarProps = {
  notice: ShownNotice
  prev: ShownNotice | undefined
  next: ShownNotice | undefined
  now: number
  left: number
  width: number
  top: number
  /** The event's rows on the to-do. */
  rows: readonly TaskRow[]
  /** `click` for the mouse, whose press may have been a drag; false for the keyboard. */
  onOpen: (click: boolean) => void
}

/**
 * One wish or event from its start to its end; its name keeps in view while
 * the bar scrolls past. The time left follows the bar, or the time until it
 * starts leads it where the row has room. An event on the to-do is marked
 * done or not; one that asks for an adventure rank says which.
 */
function TimelineBar({ notice, prev, next, now, left, width, top, rows, onOpen }: BarProps) {
  const started = notice.start <= now
  const pool = notice.banner ? poolOf(notice.banner.type) : undefined
  const rank = arGate(notice)
  const done = rows.length > 0 ? rows.every(r => r.done) : undefined
  const tip = [
    pool ? `${t.wish(text.wishes.pools[pool])} · ${notice.label}` : notice.label,
    notice.detail,
    t.period(formatDateTime(notice.start), formatDateTime(notice.end)),
    rank === undefined ? undefined : t.arTip(rank),
    done === undefined ? undefined : done ? t.done : t.notDone,
    t.open,
  ]
    .filter(Boolean)
    .join("\n")
  const countdown = started
    ? followedBy(notice, next)
      ? null
      : t.endsIn(formatCountdown(notice.end - now))
    : startFits(notice, prev, now)
      ? t.startsIn(formatCountdown(notice.start - now))
      : null
  return (
    <>
      <Tip
        as="div"
        role="button"
        tabIndex={0}
        aria-label={notice.label}
        content={tip}
        onClick={() => onOpen(true)}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onOpen(false)
          }
        }}
        className={cn(
          "absolute flex cursor-pointer items-center overflow-clip rounded-[8px] border transition-[border-color] duration-150 ease-(--ease-out-soft) hover:border-(--field-border) focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
          notice.wish
            ? "border-[color-mix(in_oklab,var(--accent)_45%,transparent)] bg-accent-soft hover:border-accent"
            : "border-border bg-surface-secondary",
        )}
        style={{ left, width, top, height: BAR_HEIGHT }}
      >
        {notice.image && <Strip image={notice.image} wish={notice.wish} />}
        <span className="sticky left-0 flex min-w-0 items-center gap-1.5 px-2.5">
          {done !== undefined &&
            (done ? (
              <CircleCheck aria-hidden size={14} className="flex-none text-(--ok)" />
            ) : (
              <Circle aria-hidden size={14} className="flex-none text-muted" />
            ))}
          <span className={cn("truncate font-semibold text-[13px]", done && "text-muted")}>
            {notice.label}
          </span>
          {rank !== undefined && <Tag>{t.ar(rank)}</Tag>}
          {notice.banner && <UpIcons fives={notice.banner.up5} />}
        </span>
      </Tip>
      {countdown && (
        <span
          className={cn(
            "tabular absolute whitespace-nowrap rounded-full bg-surface-secondary px-2 text-[11px] text-muted leading-[20px]",
            !started && "-translate-x-full",
          )}
          style={{
            left: started ? left + width + 6 : left - 6,
            top: top + (BAR_HEIGHT - 20) / 2,
          }}
        >
          {countdown}
        </span>
      )}
    </>
  )
}

/** A strip of the notice's banner at the bar's end, fading out to the left. */
function Strip({ image, wish }: { image: string; wish: boolean }) {
  return (
    <span
      aria-hidden
      style={{ backgroundImage: `url("${noticeImage(image)}")` }}
      className={cn(
        "pointer-events-none absolute inset-y-0 right-0 w-full max-w-[200px] bg-no-repeat [mask-image:linear-gradient(to_left,black_50%,transparent_90%)]",
        wish
          ? "bg-[length:auto_420%] bg-[position:100%_18%]"
          : "bg-[length:auto_420%] bg-[position:85%_8%]",
      )}
    />
  )
}

function UpIcons({ fives }: { fives: readonly number[] }) {
  return (
    <span className="flex flex-none items-center gap-1">
      {fives.slice(0, MAX_FIVES).map(id => {
        const item = itemOf(id)
        const { name, icon } = item
          ? lookup(item.kind, item.key)
          : { name: String(id), icon: undefined }
        return (
          <GameIcon
            key={id}
            icon={icon}
            label={name}
            className={cn(iconTone(5), "size-[22px] rounded-[5px] text-[10px]")}
          />
        )
      })}
    </span>
  )
}
