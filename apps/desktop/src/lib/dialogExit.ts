// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { motionAllowed, timingOf } from "./motion"

const FLIP = (rotate: number, scale: number) =>
  `perspective(500px) rotateX(${rotate}deg) scale(${scale})`
const BLUR = 4

/**
 * Plays every dialog's exit from wherever its entry has got to (index.css has
 * the entry). A CSS exit would restart from the entry's end, so a dialog
 * closed mid-entry jumped to its full look first. react-aria unmounts when the
 * backdrop's exit ends; the dialog's runs as long, and the backdrop's starts
 * from its current color too.
 */
export function watchDialogExits() {
  const watch = new MutationObserver(records => {
    for (const { target } of records) {
      if (!(target instanceof HTMLElement) || !target.matches(".alert-dialog__container")) continue
      const dialog = target.querySelector<HTMLElement>(":scope > .alert-dialog__dialog")
      if (!dialog) continue
      if (target.dataset.exiting === "true")
        leave(dialog, target.closest(".alert-dialog__backdrop"))
      // Opened again before it was gone: back to how it rests.
      else for (const a of dialog.getAnimations()) if (a.id === "dialog-exit") a.cancel()
    }
  })
  watch.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-exiting"],
  })
}

function leave(dialog: HTMLElement, backdrop: Element | null) {
  if (!motionAllowed() || dialog.getAnimations().some(a => a.id === "dialog-exit")) return
  // The entry's CSS animations keep running under the exit until it has
  // finished, so the computed style is where it has got to.
  const style = getComputedStyle(dialog)
  const turn = new DOMMatrix(style.transform)
  // perspective * rotateX * scale: m11 is the scale, m22 and m23 its cosine and sine.
  const scale = turn.m11
  const tilt = (Math.atan2(turn.m23, turn.m22) * 180) / Math.PI
  const blur = /blur\(([\d.]+)px\)/.exec(style.filter)?.[1] ?? "0"
  dialog.animate(
    [
      { opacity: style.opacity, transform: FLIP(tilt, scale), filter: `blur(${blur}px)` },
      { opacity: 0, transform: FLIP(-10, 0.8), filter: `blur(${BLUR}px)` },
    ],
    { ...timingOf("--mg-ease-soft", 200), fill: "forwards", id: "dialog-exit" },
  )
  // The backdrop's own entry is gone by now (react-aria read its animations,
  // which started its exit). It began with the dialog's, so the dialog's
  // clock tells how far its color had got.
  const elapsed = Math.max(
    0,
    ...dialog.getAnimations().map(a => (a instanceof CSSAnimation ? Number(a.currentTime) : 0)),
  )
  const entry = timingOf("--mg-ease-soft", 250)
  if (!(backdrop instanceof HTMLElement) || elapsed <= 0 || elapsed >= entry.duration) return
  const scrim = backdrop
    .getAnimations()
    .find(a => a instanceof CSSAnimation && a.animationName === "dialog-scrim-out")
  if (!(scrim?.effect instanceof KeyframeEffect)) return
  // Its exit has just begun, so the computed color is still the resting one.
  const rest = getComputedStyle(backdrop).backgroundColor
  // The entry replayed to the same moment, read and dropped before any frame.
  const replay = backdrop.animate([{ backgroundColor: "transparent" }, { backgroundColor: rest }], {
    ...entry,
    fill: "both",
  })
  replay.currentTime = elapsed
  const from = getComputedStyle(backdrop).backgroundColor
  replay.cancel()
  // The same animation, which react-aria waits for before it unmounts.
  scrim.effect.setKeyframes([{ backgroundColor: from }, { backgroundColor: "transparent" }])
}
