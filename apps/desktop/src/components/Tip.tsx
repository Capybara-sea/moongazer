// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  createElement,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/cn"
import { motionAllowed } from "@/lib/motion"

const OPEN_DELAY_MS = 400
/** A bubble's way out (controls.css). */
const LEAVE_MS = 450
/** After a tip starts to close, the next one opens at once for this long. */
const WARM_MS = 300
/** Between the trigger and the bubble, and between the bubble and the window's edges. */
const GAP = 8
const MARGIN = 8
/** A plain text tip's bubble. */
const TEXT_BUBBLE = "max-w-[300px] gap-1 whitespace-pre-line"

/** Tips open now, and when one last started to close: the next opens at once while one is warm. */
const tips = { open: 0, closedAt: Number.NEGATIVE_INFINITY }
const warm = () => tips.open > 0 || Date.now() - tips.closedAt < WARM_MS

/**
 * A bubble shown after the pointer rests on an element, or when it gets
 * keyboard focus, in place of the browser's own title box. Spread `props` on
 * the element and render `bubble` inside it. Not HeroUI's Tooltip: its
 * trigger takes focus, which it must not inside cards that are buttons. Pages
 * draw thousands of these, so a closed one is only handlers; the bubble mounts
 * when open, in a portal so scrolling lists do not clip it.
 *
 * Only the outermost tip under the pointer opens, so a block with a tip shows
 * that one tip all over, even on an icon that has its own. Keyboard focus
 * opens it at once, and so does the pointer while another tip is open or has
 * just closed.
 */
export function useTip<E extends HTMLElement = HTMLElement>(
  content: ReactNode,
  bubbleClassName = TEXT_BUBBLE,
) {
  const [phase, setPhase] = useState<"closed" | "open" | "leaving">("closed")
  const anchor = useRef<E>(null)
  // Waiting to open, and the way out before it unmounts: apart, so closing twice keeps the second.
  const opening = useRef<number | undefined>(undefined)
  const leaving = useRef<number | undefined>(undefined)
  const shown = useRef(false)
  // <Activity> runs this on hiding a page and again on showing it, keeping state and refs.
  useEffect(() => {
    setPhase("closed")
    return () => {
      clearTimeout(opening.current)
      clearTimeout(leaving.current)
      if (shown.current) tips.open--
      shown.current = false
    }
  }, [])
  if (content === undefined || content === null || content === false || content === "") {
    // Content gone while open: no bubble, and it counts as closed.
    if (phase !== "closed") {
      clearTimeout(opening.current)
      clearTimeout(leaving.current)
      if (shown.current) tips.open--
      shown.current = false
      setPhase("closed")
    }
    return { props: {}, bubble: null }
  }
  const open = () => {
    clearTimeout(opening.current)
    clearTimeout(leaving.current)
    if (!shown.current) tips.open++
    shown.current = true
    setPhase("open")
  }
  const show = (now: boolean) => {
    if (anchor.current?.parentElement?.closest("[data-tip]")) return
    clearTimeout(opening.current)
    if (now || phase === "leaving" || warm()) open()
    else opening.current = window.setTimeout(open, OPEN_DELAY_MS)
  }
  const hide = () => {
    clearTimeout(opening.current)
    if (!shown.current) return
    shown.current = false
    tips.open--
    tips.closedAt = Date.now()
    if (!motionAllowed()) return setPhase("closed")
    setPhase("leaving")
    leaving.current = window.setTimeout(() => setPhase("closed"), LEAVE_MS)
  }
  const props = {
    ref: anchor,
    "data-tip": "",
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") show(false)
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (event: React.FocusEvent) => {
      if (event.target.matches(":focus-visible")) show(true)
    },
    onBlur: hide,
  }
  const bubble =
    phase === "closed" ? null : (
      <Bubble
        anchor={anchor}
        className={bubbleClassName}
        leaving={phase === "leaving"}
        onClose={hide}
      >
        {content}
      </Bubble>
    )
  return { props, bubble }
}

type TipProps = Omit<HTMLAttributes<HTMLElement>, "content"> & {
  /** What the bubble says; none shows no bubble. Text keeps its line breaks. */
  content: ReactNode
  /**
   * The element the tip is on; a span unless the layout needs another. Give
   * it the `contents` class to wrap a control without a box of its own.
   */
  as?: "span" | "div" | "li" | "p"
  /** The bubble's width and padding, for content other than plain text. */
  bubbleClassName?: string
}

/** An element with a tip: see useTip. */
export function Tip({ content, as = "span", bubbleClassName, children, ...rest }: TipProps) {
  const tip = useTip(content, bubbleClassName)
  return createElement(as, { ...rest, ...tip.props }, children, tip.bubble)
}

type BubbleProps = {
  anchor: RefObject<HTMLElement | null>
  className: string
  /** Closing: it shrinks and fades out, then goes. */
  leaving: boolean
  onClose: () => void
  children: ReactNode
}

function Bubble({ anchor, className, leaving, onClose, children }: BubbleProps) {
  const box = useRef<HTMLDivElement>(null)
  // Below the trigger, or above it when only that fits, or as low as the window lets it when
  // neither does, over the trigger; placed before paint.
  useLayoutEffect(() => {
    // A `contents` wrapper has no box of its own; its first child stands for it.
    const node = anchor.current
    const target =
      node && getComputedStyle(node).display === "contents" ? node.firstElementChild : node
    const at = target?.getBoundingClientRect()
    const element = box.current
    if (!at || !element) return
    const below = at.bottom + GAP
    const above = at.top - GAP - element.offsetHeight
    const lowest = Math.max(MARGIN, innerHeight - MARGIN - element.offsetHeight)
    const fitsBelow = below <= lowest
    element.style.top = `${fitsBelow ? below : above >= MARGIN ? above : lowest}px`
    // It grows from its corner by the trigger.
    element.style.transformOrigin = !fitsBelow && above >= MARGIN ? "left bottom" : "left top"
    element.style.left = `${Math.max(MARGIN, Math.min(at.left - 4, innerWidth - element.offsetWidth - MARGIN))}px`
  }, [anchor])
  // The bubble stays where it was placed, so it goes when anything scrolls.
  useEffect(() => {
    addEventListener("scroll", onClose, { capture: true, passive: true })
    return () => removeEventListener("scroll", onClose, { capture: true })
  }, [onClose])

  return createPortal(
    <div
      ref={box}
      role="tooltip"
      className={cn(
        "mg-tip pointer-events-none fixed z-[calc(var(--z-index-overlay)+1)] flex flex-col rounded-[12px] border border-border bg-overlay px-3 py-2 text-[12px] text-foreground leading-[1.6] shadow-(--pop-shadow)",
        leaving && "is-leaving",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  )
}
