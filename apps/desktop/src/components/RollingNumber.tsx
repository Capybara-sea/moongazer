// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { createContext, useContext, useLayoutEffect, useRef, useState } from "react"
import { formatNumber } from "@/lib/format"
import { motionAllowed } from "@/lib/motion"

/**
 * What the numbers on a page belong to: the account and the snapshot chosen.
 * When it changes, numbers show their new value at once instead of rolling.
 */
export const RollReset = createContext("")

/** The current RollReset, for parts that start other motion on the same changes. */
export function useRollReset() {
  return useContext(RollReset)
}

/** How long a roll takes (--mg-spring-num, 535 ms) and a little more; then it is plain text again. */
const SETTLE = 560
/** Each column holds 0-9 five times and starts in the middle copy, so it can roll either way. */
const COLUMN = Array.from({ length: 50 }, (_, i) => i % 10).join("\n")
const MIDDLE = 20
/**
 * How long after it shows (first, or with its page again) a number does not
 * roll: a page shown again first draws what it had, then the changes held back.
 */
const QUIET = 500

export type Seen = {
  text: string
  /** The number the text writes, when known; else its digits are compared. */
  value?: number
  reset: string
}

/**
 * Whether a change of number rolls. Not the first time it shows, nor just
 * after its page was shown again (`shownFor`, in ms), not when the account or
 * snapshot changed, not while the window is hidden, and not with motion off.
 */
export function shouldRoll(
  prev: Seen | undefined,
  next: Seen,
  env: { hidden: boolean; motion: boolean; shownFor: number },
) {
  return (
    prev !== undefined &&
    prev.text !== next.text &&
    prev.reset === next.reset &&
    sameShape(prev.text, next.text) &&
    direction(prev, next) !== 0 &&
    /\d/.test(prev.text) &&
    /\d/.test(next.text) &&
    env.shownFor >= QUIET &&
    !env.hidden &&
    env.motion
  )
}

/**
 * Whether two texts write their numbers the same way: the same characters
 * besides digits and thousands separators, and as many decimals. A point,
 * unit or word that comes, goes or moves ("11.9M" to "12M", "short 3" to "3")
 * is shown at once.
 */
function sameShape(a: string, b: string) {
  return shape(a) === shape(b)
}

function shape(text: string) {
  return text
    .replace(/,/g, "")
    .replace(/(\.?)(\d+)/g, (_, point: string, digits: string) =>
      point ? point + "#".repeat(digits.length) : "#",
    )
}

/**
 * 1 when the number grew, -1 when it shrank, 0 when the same (another format
 * of it). Without values the digits are compared, which holds only for texts
 * of the same shape.
 */
export function direction(prev: Seen, next: Seen) {
  const a = prev.value ?? Number(prev.text.replace(/\D/g, ""))
  const b = next.value ?? Number(next.text.replace(/\D/g, ""))
  return Math.sign(b - a)
}

/**
 * A place, counted from the right: a digit, or a run of other characters kept
 * together so that it is laid out as in plain text; where it rests (its
 * column's line) and whether it is out.
 */
export type Place = { char: string; digit: boolean; p: number; out: boolean }

/** A place as it rolls: from where it is to where it goes, shown or gone at each end. */
export type Slot = {
  char: string
  digit: boolean
  from: number
  to: number
  outFrom: boolean
  outTo: boolean
  /** Not rolled: a new place, or one that is not a digit before or after. */
  fresh: boolean
}

const isDigit = (c: string) => /^\d$/.test(c)
/** A text's places from the right: each digit, and each run of other characters. */
const piecesOf = (text: string) => (text.match(/\d|\D+/g) ?? []).reverse()

/** The places of a number at rest, from the right. */
export function placesOf(text: string): Place[] {
  return piecesOf(text).map(char => ({
    char,
    digit: isDigit(char),
    p: isDigit(char) ? MIDDLE + Number(char) : 0,
    out: false,
  }))
}

/**
 * Each place's roll from `base` (where the places are, or are going) to
 * `next`, lined up from the right: digits roll up when the number grows and
 * down when it shrinks, by at most nine lines, ending in the middle copy;
 * new places widen in and gone ones narrow out; other characters (separators,
 * units, words) change where they are.
 */
export function planRoll(base: Place[], next: string, dir: number): Slot[] {
  const chars = piecesOf(next)
  const slots: Slot[] = []
  for (let i = 0; i < Math.max(base.length, chars.length); i++) {
    const was = base[i]
    const char = chars[i]
    if (char === undefined) {
      if (was) slots.push({ ...still(was.char, was.p), outFrom: was.out, outTo: true })
      continue
    }
    const digit = isDigit(char)
    const rest = digit ? MIDDLE + Number(char) : 0
    if (!was || was.out) {
      slots.push({ ...still(char, rest), outFrom: true, outTo: false, fresh: true })
    } else if (digit && was.digit) {
      const d = Number(char)
      const at = was.p % 10
      const by = dir > 0 ? (d - at + 10) % 10 : -((at - d + 10) % 10)
      // Ends in the middle copy, so that a column going on from a roll never runs out.
      slots.push({ ...still(char, rest - by), to: rest, outFrom: false, outTo: false })
    } else {
      slots.push({ ...still(char, rest), outFrom: false, outTo: false, fresh: true })
    }
  }
  return slots
}

function still(char: string, p: number) {
  return { char, digit: isDigit(char), from: p, to: p, fresh: false }
}

/** `jump`: the start is set at once, as the columns go on from where they are. */
type Roll = { phase: "from" | "to"; slots: Slot[]; jump?: boolean }

/** Where each place's column is now, in lines, by place; undefined where there is none. */
function linesNow(box: HTMLElement | null) {
  return [...(box?.querySelectorAll(".mg-roll__place") ?? [])].map(place => {
    const col = place.querySelector<HTMLElement>(".mg-roll__col")
    if (!col) return undefined
    const line = col.getBoundingClientRect().height / 50
    const y = Number.parseFloat(getComputedStyle(col).translate.split(" ")[1] ?? "0")
    return line > 0 && Number.isFinite(y) ? -y / line : undefined
  })
}

type Props = { value: number; text?: string } | { text: string; value?: undefined }

/**
 * A number that rolls to its new value, digit by digit, when it changes
 * (Sliding Number): plain text at rest and the first time it shows, and only
 * while it rolls a column for each digit, which screen readers skip for the
 * whole number. `text` is the number as written ("3,280", "1.2K", "12 left");
 * its digits roll and the rest stays. Put it where the text is tabular.
 */
export function RollingNumber(props: Props) {
  const text = props.text ?? formatNumber(props.value ?? 0)
  const reset = useContext(RollReset)
  const [roll, setRoll] = useState<Roll | null>(null)
  const seen = useRef<Seen | undefined>(undefined)
  const rolling = useRef<Place[] | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const timer = useRef(0)
  const shownAt = useRef(0)

  // Run again when its page is shown again after <Activity> hid it: the number is forgotten
  // meanwhile, so it shows at once.
  useLayoutEffect(() => {
    shownAt.current = performance.now()
    return () => {
      seen.current = undefined
      rolling.current = null
      clearTimeout(timer.current)
      setRoll(null)
    }
  }, [])

  useLayoutEffect(() => {
    const prev = seen.current
    const next = { text, value: props.value, reset }
    seen.current = next
    if (prev && prev.text === next.text && prev.reset === next.reset) return
    if (
      !prev ||
      !shouldRoll(prev, next, {
        hidden: document.hidden,
        motion: motionAllowed(),
        shownFor: performance.now() - shownAt.current,
      })
    ) {
      rolling.current = null
      clearTimeout(timer.current)
      setRoll(null)
      return
    }
    // Changed again while rolling: planned from where the columns are going, and
    // started from where they are now, moved by whole turns to match the plan.
    const going = rolling.current
    const base = going ?? placesOf(prev.text)
    const slots = planRoll(base, text, direction(prev, next))
    if (going) {
      const now = linesNow(box.current)
      slots.forEach((s, i) => {
        const was = base[i]
        const at = now[i]
        if (s.digit && !s.fresh && was?.digit && at !== undefined) s.from += at - was.p
      })
    }
    rolling.current = slots.map(s => ({ char: s.char, digit: s.digit, p: s.to, out: s.outTo }))
    setRoll({ phase: "from", slots, jump: going !== null })
  }, [text, props.value, reset])

  useLayoutEffect(() => {
    if (roll?.phase !== "from") return
    // Its start is laid out first, so that the change after it is a transition.
    box.current?.getBoundingClientRect()
    setRoll({ phase: "to", slots: roll.slots })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      rolling.current = null
      setRoll(null)
    }, SETTLE)
  }, [roll])

  if (!roll) return text
  const to = roll.phase === "to"
  return (
    <span ref={box} data-jump={(!to && roll.jump) || undefined} className="mg-roll tabular">
      <span className="sr-only">{text}</span>
      <span aria-hidden className="mg-roll__places">
        {roll.slots.map((s, i) => (
          <span
            // Counted from the right, so a place keeps its node as digits come on the left.
            // biome-ignore lint/suspicious/noArrayIndexKey: the index is the place
            key={i}
            data-out={(to ? s.outTo : s.outFrom) || undefined}
            data-fresh={s.fresh || undefined}
            className="mg-roll__place"
          >
            <span className={s.digit ? "mg-roll__ghost" : undefined}>{s.char}</span>
            {s.digit && (
              <span
                className="mg-roll__col"
                style={{ translate: `0 calc(${to ? s.to : s.from} * -1lh)` }}
              >
                {COLUMN}
              </span>
            )}
          </span>
        ))}
      </span>
    </span>
  )
}
