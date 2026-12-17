// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { CardPull } from "./poolCards"

/** Room at each end of a lane for half a star. */
export const LANE_PAD = 7
/** The lane's height and its line's place in it. */
export const LANE = 22
export const LANE_MID = 11

/**
 * A run's wishes, `start` to `end` of `pulls`, as SVG path data by kind of
 * mark. One path per rarity; a large imported archive need not create a DOM
 * node per pull. The top rank is a star, the one below a tick, the rest dots;
 * the colors stay those of the rank.
 */
export function laneMarks(
  pulls: readonly CardPull[],
  top: number,
  start: number,
  end: number,
  step: number,
) {
  const paths = { dot: "", tick3: "", tick4: "", star4: "", star5: "", unknown: "" }
  for (let i = start; i < end; i++) {
    const x = (LANE_PAD + (i - start) * step).toFixed(2)
    const rank = pulls[i]?.rank ?? 0
    if (!rank) paths.unknown += `M${x} 8v6`
    else if (rank >= top)
      paths[rank >= 5 ? "star5" : "star4"] +=
        `M${x} 4l1.8 5.2 4.8 1.8-4.8 1.8-1.8 5.2-1.8-5.2L${Number(x) - 6.6} 11l4.8-1.8z`
    else if (rank === top - 1) paths[rank === 4 ? "tick4" : "tick3"] += `M${x} 7v8`
    else paths.dot += `M${x} 10.4v1.2`
  }
  return paths
}

/** The numbers over the lanes: the first, the last, and round ones between as far apart as they fit. */
export function laneTicks(scale: number, width: number) {
  const stride = Math.max(5, Math.ceil(scale / Math.max(2, Math.floor(width / 56)) / 5) * 5)
  const ticks = [1]
  for (let i = stride; i < scale - stride / 2; i += stride) ticks.push(i)
  if (scale > 1) ticks.push(scale)
  return ticks
}
