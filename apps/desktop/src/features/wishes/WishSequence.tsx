// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react"
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import type { Pull } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime } from "@/lib/format"
import { type Fragment, PAGE_SIZE, type PoolPresentation } from "./archivePresentation"
import { itemView, TAG_TONES } from "./items"

const t = text.wishes.archive
const PAD = 9
const MID = 11

/** Lanes align by observed pull position. IDs, counts and tags remain those of the native archive. */
export function WishSequence({ data, pulls }: { data: PoolPresentation; pulls: readonly Pull[] }) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(data.fragments.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const wrapper = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState(0)
  const hasData = data.scale > 0
  useEffect(() => {
    const node = wrapper.current
    if (!node || !hasData) return
    const observer = new ResizeObserver(entries => {
      const entry = entries[0]
      if (entry) setMeasured(entry.contentRect.width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasData])
  if (!hasData) return <p className="wish-archive-empty">{text.wishes.row.empty}</p>
  const width = Math.max(measured, 160, Math.min(3600, (data.scale - 1) * 3 + PAD * 2))
  const step = data.scale === 1 ? 0 : (width - 2 * PAD) / (data.scale - 1)
  const x = (index: number) => PAD + index * step
  const stride = Math.max(5, Math.ceil(data.scale / Math.max(2, Math.floor(width / 56)) / 5) * 5)
  const ticks = [1]
  for (let i = stride; i < data.scale - stride / 2; i += stride) ticks.push(i)
  if (data.scale > 1) ticks.push(data.scale)
  return (
    <section className="wish-seq" aria-label={t.sequence}>
      <div className="wish-seq-scroll" ref={wrapper}>
        <div style={{ width }}>
          <div className="wish-seq-axis" aria-hidden>
            {ticks.map(i => (
              <span key={i} style={{ left: x(i - 1) }}>
                {i}
              </span>
            ))}
          </div>
          {data.fragments.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(fragment => (
            <SequenceRow
              key={fragment.terminal?.id ?? "current"}
              fragment={fragment}
              pulls={pulls}
              width={width}
              step={step}
            />
          ))}
        </div>
      </div>
      {pages > 1 && (
        <div className="wish-archive-pages">
          <button
            type="button"
            aria-label={t.previous}
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft aria-hidden size={15} />
          </button>
          <span role="status">
            {current + 1} / {pages}
          </span>
          <button
            type="button"
            aria-label={t.next}
            disabled={current + 1 === pages}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight aria-hidden size={15} />
          </button>
        </div>
      )}
    </section>
  )
}

type Peek = { index: number; x: number; y: number }
function SequenceRow({
  fragment,
  pulls,
  width,
  step,
}: {
  fragment: Fragment
  pulls: readonly Pull[]
  width: number
  step: number
}) {
  const { start, end, terminal } = fragment
  const length = end - start
  const item = terminal && itemView(terminal.itemId, terminal.name)
  const name = item?.name ?? t.inProgress
  const [peek, setPeek] = useState<Peek>()
  const plot = useRef<HTMLButtonElement>(null)
  const keyboardScroll = useRef<{ scroller: Element; left: number } | null>(null)
  const hide = useCallback(() => {
    keyboardScroll.current = null
    setPeek(undefined)
  }, [])
  const help = useId()
  const tip = useId()
  const showing = peek !== undefined
  useEffect(() => {
    if (!showing) return
    const scroll = (event: Event) => {
      const moved = keyboardScroll.current
      if (!moved || event.target !== moved.scroller || moved.scroller.scrollLeft !== moved.left)
        return hide()
      keyboardScroll.current = null
      const rect = plot.current?.getBoundingClientRect()
      if (rect)
        setPeek(
          current =>
            current && {
              index: current.index,
              x: rect.left + PAD + current.index * step,
              y: rect.top,
            },
        )
    }
    const outside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !plot.current?.contains(event.target)) hide()
    }
    window.addEventListener("scroll", scroll, true)
    window.addEventListener("resize", hide)
    window.addEventListener("pointerdown", outside)
    return () => {
      window.removeEventListener("scroll", scroll, true)
      window.removeEventListener("resize", hide)
      window.removeEventListener("pointerdown", outside)
    }
  }, [hide, showing, step])
  function show(i: number) {
    const rect = plot.current?.getBoundingClientRect()
    if (rect && i >= 0 && i < length)
      setPeek({ index: i, x: rect.left + PAD + i * step, y: rect.top })
    else hide()
  }
  function point(e: PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - rect.left - PAD
    if (step === 0 && Math.abs(dx) > PAD) return hide()
    show(step ? Math.round(dx / step) : 0)
  }
  function key(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "Escape") return hide()
    const index = peek?.index ?? 0
    const next =
      e.key === "ArrowLeft"
        ? Math.max(0, index - 1)
        : e.key === "ArrowRight"
          ? Math.min(length - 1, index + 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? length - 1
              : undefined
    if (next === undefined) return
    e.preventDefault()
    const scroller = plot.current?.closest(".wish-seq-scroll")
    const x = PAD + step * next
    if (scroller && (x < scroller.scrollLeft || x > scroller.scrollLeft + scroller.clientWidth)) {
      const before = scroller.scrollLeft
      scroller.scrollTo({ left: Math.max(0, x - scroller.clientWidth / 2), behavior: "instant" })
      // The scroll event follows the key handler. Only the resulting position
      // on this viewport belongs to keyboard navigation; dismiss on other scrolls.
      if (scroller.scrollLeft !== before)
        keyboardScroll.current = { scroller, left: scroller.scrollLeft }
    }
    show(next)
  }
  const active = peek && pulls[start + peek.index]
  return (
    <div className="wish-seq-row">
      <div className="wish-seq-name">
        {item ? (
          <GameIcon
            label={item.name}
            icon={item.icon}
            className={cn("size-6 rounded-md", iconTone(5))}
          />
        ) : (
          <Sparkles aria-hidden size={16} />
        )}
        <strong title={name}>{name}</strong>
        {start === 0 && <small>{t.archiveEdge}</small>}
        {terminal?.tag && (
          <Tag small {...TAG_TONES[terminal.tag]}>
            {text.wishes.tags[terminal.tag]}
          </Tag>
        )}
        <b>{text.wishes.calc.pulls(length)}</b>
      </div>
      {length ? (
        <button
          type="button"
          ref={plot}
          className="wish-seq-track"
          aria-label={`${name} · ${text.wishes.calc.pulls(length)}`}
          aria-describedby={showing ? `${help} ${tip}` : help}
          onFocus={() => show(0)}
          onBlur={hide}
          onKeyDown={key}
          onClick={e => {
            if (!e.detail) show(peek?.index ?? 0)
          }}
          onPointerMove={e => {
            if (e.pointerType === "mouse") point(e)
          }}
          onPointerUp={e => {
            if (e.pointerType !== "mouse") point(e)
          }}
          onPointerLeave={e => {
            if (e.pointerType === "mouse") hide()
          }}
        >
          <Marks pulls={pulls} start={start} end={end} width={width} step={step} />
          {peek && <i aria-hidden style={{ left: PAD + peek.index * step }} />}
        </button>
      ) : (
        <div className="wish-seq-track">
          <Marks pulls={pulls} start={start} end={end} width={width} step={step} />
        </div>
      )}
      {length > 0 && (
        <span id={help} className="sr-only">
          {t.keys}
        </span>
      )}
      {peek &&
        active &&
        createPortal(
          <div
            id={tip}
            role="tooltip"
            className="wish-seq-tip"
            style={{
              left: Math.max(8, Math.min(peek.x - 60, window.innerWidth - 186)),
              top: peek.y < 90 ? peek.y + 24 : peek.y - 67,
            }}
          >
            <span>
              {t.position(peek.index + 1)} ·{" "}
              {active.rank ? text.wishes.full.star(active.rank) : t.unknown}
            </span>
            <strong>{itemView(active.itemId, active.name).name}</strong>
            <time>{formatDateTime(active.time)}</time>
          </div>,
          document.body,
        )}
    </div>
  )
}

const Marks = memo(function Marks({
  pulls,
  start,
  end,
  width,
  step,
}: {
  pulls: readonly Pull[]
  start: number
  end: number
  width: number
  step: number
}) {
  const length = end - start
  const endX = PAD + Math.max(0, length - 1) * step
  // One path per rarity; a large imported archive need not create a DOM node per pull.
  const paths = { three: "", four: "", five: "", unknown: "" }
  for (let i = start; i < end; i++) {
    const x = (PAD + (i - start) * step).toFixed(2)
    const rank = pulls[i]?.rank
    if (rank === 5)
      paths.five += `M${x} 4l1.8 5.2 4.8 1.8-4.8 1.8-1.8 5.2-1.8-5.2L${Number(x) - 6.6} 11l4.8-1.8z`
    else if (rank === 4) paths.four += `M${x} 7v8`
    else if (rank === 3) paths.three += `M${x} 10.4v1.2`
    else paths.unknown += `M${x} 8v6`
  }
  return (
    <svg width={width} height={22} viewBox={`0 0 ${width} 22`} aria-hidden="true" focusable="false">
      <line className="wish-track-base" x1={PAD} y1={MID} x2={width - PAD} y2={MID} />
      {length > 1 && <line className="wish-track-run" x1={PAD} y1={MID} x2={endX} y2={MID} />}
      <path className="wish-mark-three" d={paths.three} />
      <path className="wish-mark-four" d={paths.four} />
      <path className="wish-mark-unknown" d={paths.unknown} />
      <path className="wish-mark-five" d={paths.five} />
    </svg>
  )
})
