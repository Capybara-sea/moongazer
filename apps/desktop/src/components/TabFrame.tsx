// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { motionAllowed, timingOf } from "@/lib/motion"
import { useHeightGlide } from "@/lib/useHeightGlide"
import { tabIds } from "./Segmented"

/** How long the old panel takes to leave before the new one comes in. */
const LEAVE_MS = 150
/** How long a new panel's parts keep their way in (300 ms, and a little to spare). */
const ENTER_MS = 400

/**
 * The parts of a panel that move: its children, except one holding glass,
 * where its glass panels and its other parts move instead, however deep they
 * lie (RULES 5: nothing above a glass panel fades or blurs). A panel moves
 * whole with the glass in it. The same in controls.css.
 */
const PARTS =
  ":scope > :is(.glass, :not(:has(.glass))), :scope :not(.glass, .glass *):has(.glass) > :is(.glass, :not(:has(.glass)))"

type Props<T extends string> = {
  value: T
  /** The tabs in order, which gives the side a panel comes from. */
  order: readonly T[]
  render: (value: T) => ReactNode
  /** Its Segmented's idBase (mode "tab"): the panels become its tab panels. */
  idBase?: string
  /** Panels kept mounted and hidden once shown, so that they keep their state. */
  keep?: readonly T[]
  /** Called once a panel has taken the old one's place (and on the first). */
  onShown?: (value: T) => void
  className?: string
  panelClassName?: string
}

/**
 * The content under tabs. On a switch the old panel leaves towards the side it
 * gives way to (150 ms), then the new one comes in from the other, and the
 * frame slides to the new height (controls.css). Back to the leaving tab on
 * the way, its panel turns back from where it is. Motion off, it just swaps.
 */
export function TabFrame<T extends string>(props: Props<T>) {
  const { value, order, render, idBase, keep = [], onShown, className, panelClassName } = props
  const [shown, setShown] = useState(value)
  const [phase, setPhase] = useState<"still" | "leaving" | "entering">("still")
  const [dir, setDir] = useState(1)
  const [kept, setKept] = useState<readonly T[]>(() => (keep.includes(value) ? [value] : []))
  const frame = useRef<HTMLDivElement>(null)
  const panels = useRef(new Map<T, HTMLDivElement>())
  const target = useRef(value)
  target.current = value
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // A turn back's animations, which would outweigh the way out of a switch after it.
  const back = useRef<Animation[]>([])
  useHeightGlide(frame, shown)

  const side = (to: T, from: T) => (order.indexOf(to) < order.indexOf(from) ? -1 : 1)
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new value starts a switch
  useLayoutEffect(() => {
    if (value === shown) {
      if (phase === "leaving") {
        clearTimeout(timer.current)
        back.current = comeBack(panels.current.get(shown))
        setPhase("still")
      }
      return
    }
    stopAll(back)
    if (!motionAllowed()) {
      clearTimeout(timer.current)
      setShown(value)
      setPhase("still")
      return
    }
    // Leaving already: it goes on the same way, and the newest pick comes in after.
    if (phase === "leaving") return
    clearTimeout(timer.current)
    setDir(side(value, shown))
    setPhase("leaving")
    timer.current = setTimeout(() => {
      const next = target.current
      setDir(side(next, shown))
      setShown(next)
      setPhase("entering")
      timer.current = setTimeout(() => setPhase("still"), ENTER_MS)
    }, LEAVE_MS)
  }, [value])
  // Hidden on the way (<Activity>), the switch ends at once, so it is at rest when shown again.
  useLayoutEffect(
    () => () => {
      clearTimeout(timer.current)
      stopAll(back)
      setShown(target.current)
      setPhase("still")
    },
    [],
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: called for a new panel only
  useLayoutEffect(() => {
    onShown?.(shown)
  }, [shown])
  const nextKept = keptWith(kept, keep, shown)
  if (nextKept !== kept) setKept(nextKept)

  const mounted = mountedPanels(order, shown, nextKept)
  return (
    <div ref={frame} className={className}>
      {mounted.map(v => {
        const on = v === shown
        const ids = idBase === undefined ? undefined : tabIds(idBase, v)
        return (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: a tab panel takes aria-labelledby; Biome reads a role written as a condition as none
          <div
            key={v}
            ref={el => {
              if (el) panels.current.set(v, el)
              else panels.current.delete(v)
            }}
            hidden={!on}
            role={ids && "tabpanel"}
            id={ids?.panel}
            aria-labelledby={ids?.tab}
            data-tab-panel=""
            data-leaving={(on && phase === "leaving") || undefined}
            data-entering={(on && phase === "entering") || undefined}
            data-back={dir < 0 || undefined}
            className={panelClassName}
          >
            {render(v)}
          </div>
        )
      })}
    </div>
  )
}

/** The panels to keep once `shown` is: `kept` itself when unchanged. */
export function keptWith<T>(kept: readonly T[], keep: readonly T[], shown: T): readonly T[] {
  return keep.includes(shown) && !kept.includes(shown) ? [...kept, shown] : kept
}

/** The panels mounted, in order: the one shown and the ones kept. */
export function mountedPanels<T>(order: readonly T[], shown: T, kept: readonly T[]) {
  return order.filter(v => v === shown || kept.includes(v))
}

function stopAll(animations: { current: Animation[] }) {
  for (const animation of animations.current) animation.cancel()
  animations.current = []
}

/** Brings a leaving panel's parts back to rest from where they are, without playing the way in again. */
function comeBack(panel: HTMLDivElement | undefined) {
  if (!panel) return []
  const slide = timingOf("--mg-ease-enter", 300)
  const blur = timingOf("--mg-ease-enter", 160)
  const animations: Animation[] = []
  for (const part of panel.querySelectorAll<HTMLElement>(PARTS)) {
    const now = getComputedStyle(part)
    animations.push(
      part.animate(
        [
          { opacity: now.opacity, translate: now.translate },
          { opacity: 1, translate: "0 0" },
        ],
        slide,
      ),
    )
    if (now.filter !== "none") {
      animations.push(part.animate([{ filter: now.filter }, { filter: "none" }], blur))
    }
  }
  return animations
}
