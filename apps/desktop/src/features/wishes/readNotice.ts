// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { poolOf } from "@/domain/wishes"
import { text } from "@/i18n"
import type { WishProgress, WishReadEnd } from "@/lib/backend/wishes"

const t = text.wishes

/**
 * What a finished read says: the outcome first, then the records it added before an error, or
 * with none new, why that may be.
 */
export function readLines(end: WishReadEnd): string[] {
  const added = end.added.reduce((sum, [, count]) => sum + count, 0)
  if (!end.error) {
    const done = t.notice.readDone(added, readParts(end.added))
    return added > 0 ? [done] : [done, t.notice.readDelay]
  }
  return [
    t.notice.readErrors[end.error],
    ...(added > 0 ? [t.notice.readSaved(added, readParts(end.added))] : []),
  ]
}

/** New records by pool, each "<pool> <count>", in a list. */
function readParts(added: [number, number][]) {
  return t.list(
    added
      .filter(([, count]) => count > 0)
      .map(([banner, count]) => t.notice.readPart(bannerName(banner), count)),
  )
}

/** A banner's name as reads show it; Miliastra Wonderland's two kinds are 1000 and 2000. */
export function bannerName(banner: number): string {
  if (banner === 1000) return t.ugcPools.standard
  if (banner === 2000) return t.ugcPools.event
  const pool = poolOf(banner)
  return pool ? t.pools[pool] : String(banner)
}

/** What a read under way is on: the first banner not done, and the page it is fetching. */
export function readingLine(progress: WishProgress): string | undefined {
  const at = progress.banners.find(banner => !banner.done)
  return at && t.notice.readingPage(bannerName(at.banner), at.page + 1)
}
