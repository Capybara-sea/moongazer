// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { motionAllowed, timingOf } from "./motion"

const FLIP = (rotate: number, scale: number) =>
  `perspective(500px) rotateX(${rotate}deg) scale(${scale})`
const BLUR = 4
const EXIT = "dialog-exit"
const BACK = "dialog-back"
const COLOR = "backgroundColor"
/** The color each backdrop's exit started from, and when it started. */
const scrims = new WeakMap<Element, { start: string; began?: number }>()

/**
 * Plays every dialog's exit from wherever its entry has got to (index.css has
 * the entry). A CSS exit would restart from the entry's end, so a dialog
 * closed mid-entry jumped to its full look first. react-aria unmounts when the
 * backdrop's exit ends; the dialog's runs as long, and the backdrop's starts
 * from its current color too. Opened again mid-exit, both glide back from
 * where they are with the entry's timing; react-aria keeps the same elements
 * and does not replay the entry.
 */
export function watchDialogExits() {
  const watch = new MutationObserver(records => {
    for (const { target } of records) {
      if (!(target instanceof HTMLElement) || !target.matches(".alert-dialog__container")) continue
      const dialog = target.querySelector<HTMLElement>(":scope > .alert-dialog__dialog")
      if (!dialog) continue
      const backdrop = target.closest(".alert-dialog__backdrop")
      if (target.dataset.exiting === "true") leave(dialog, backdrop)
      else back(dialog, backdrop)
    }
  })
  watch.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-exiting"],
  })
}

/** The dialog's opacity, transform and blur as they show now. */
function pose(dialog: HTMLElement) {
  const style = getComputedStyle(dialog)
  const turn = new DOMMatrix(style.transform)
  // perspective * rotateX * scale: m11 is the scale, m22 and m23 its cosine and sine.
  const tilt = (Math.atan2(turn.m23, turn.m22) * 180) / Math.PI
  // Tiny blurs come back in exponent form ("1.23e-05px").
  const blur = Number.parseFloat(/blur\(([-\d.e+]+)px\)/i.exec(style.filter)?.[1] ?? "0") || 0
  return { opacity: style.opacity, transform: FLIP(tilt, turn.m11), filter: `blur(${blur}px)` }
}

function leave(dialog: HTMLElement, backdrop: Element | null) {
  if (!motionAllowed() || dialog.getAnimations().some(a => a.id === EXIT)) return
  // The entry's CSS animations, or a glide back, keep running under the exit
  // until they end, so the computed style is where they have got to.
  const from = pose(dialog)
  const gliding =
    backdrop?.getAnimations().some(a => a.id === BACK) &&
    getComputedStyle(backdrop as Element).backgroundColor
  // Finished, not cancelled: react-aria waits on the backdrop's animations.
  for (const a of [...dialog.getAnimations(), ...(backdrop?.getAnimations() ?? [])])
    if (a.id === BACK) a.finish()
  dialog.animate([from, { opacity: 0, transform: FLIP(-10, 0.8), filter: `blur(${BLUR}px)` }], {
    ...timingOf("--mg-ease-soft", 200),
    fill: "forwards",
    id: EXIT,
  })
  if (!(backdrop instanceof HTMLElement)) return
  const scrim = backdrop
    .getAnimations()
    .find(a => a instanceof CSSAnimation && a.animationName === "dialog-scrim-out")
  if (!(scrim?.effect instanceof KeyframeEffect)) return
  // Its exit has just begun, so the computed color is still the resting one.
  let start = gliding || getComputedStyle(backdrop).backgroundColor
  // The backdrop's own entry is gone by now (react-aria read its animations,
  // which started its exit). It began with the dialog's, so the dialog's
  // clock tells how far its color had got.
  const elapsed = Math.max(
    0,
    ...dialog.getAnimations().map(a => (a instanceof CSSAnimation ? Number(a.currentTime) : 0)),
  )
  const entry = timingOf("--mg-ease-soft", 250)
  if (!gliding && elapsed > 0 && elapsed < entry.duration)
    start = colorAt(backdrop, [{ [COLOR]: "transparent" }, { [COLOR]: start }], entry, elapsed)
  const record: { start: string; began?: number } = { start }
  scrims.set(backdrop, record)
  scrim.ready.then(a => (record.began = Number(a.startTime))).catch(() => {})
  // The same animation, which react-aria waits for before it unmounts. A CSS
  // animation's curve lives on its keyframes, so the new ones carry it.
  const { easing } = timingOf("--mg-ease-soft")
  scrim.effect.setKeyframes([{ [COLOR]: start, easing }, { [COLOR]: "transparent" }])
}

function back(dialog: HTMLElement, backdrop: Element | null) {
  const exit = dialog.getAnimations().find(a => a.id === EXIT)
  if (!exit) return
  const from = pose(dialog)
  exit.cancel()
  const fade = timingOf("--mg-ease-soft", 200)
  dialog.animate([{ opacity: from.opacity }, { opacity: 1 }], { ...fade, id: BACK })
  dialog.animate(
    [
      { transform: from.transform, filter: from.filter },
      { transform: FLIP(0, 1), filter: "blur(0px)" },
    ],
    { ...timingOf("--mg-spring-dialog"), id: BACK },
  )
  const scrim = backdrop && scrims.get(backdrop)
  if (!(backdrop instanceof HTMLElement) || !scrim) return
  scrims.delete(backdrop)
  // CSS has dropped the scrim's exit by now, so it is replayed to that moment.
  const elapsed =
    scrim.began === undefined ? 0 : Number(document.timeline.currentTime) - scrim.began
  const now = colorAt(
    backdrop,
    [{ [COLOR]: scrim.start }, { [COLOR]: "transparent" }],
    fade,
    elapsed,
  )
  // Closed mid-entry, it is still entering, so CSS starts its entry over:
  // the glide replaces it.
  for (const a of backdrop.getAnimations())
    if (a instanceof CSSAnimation && a.animationName === "dialog-scrim-in") a.cancel()
  const rest = getComputedStyle(backdrop).backgroundColor
  backdrop.animate([{ [COLOR]: now }, { [COLOR]: rest }], {
    ...timingOf("--mg-ease-soft", 250),
    id: BACK,
  })
}

/** The color `frames` give at `time`, replayed and dropped before any frame. */
function colorAt(
  el: HTMLElement,
  frames: Keyframe[],
  timing: { duration: number; easing: string },
  time: number,
) {
  const replay = el.animate(frames, { ...timing, fill: "both" })
  replay.currentTime = time
  const color = getComputedStyle(el).backgroundColor
  replay.cancel()
  return color
}
