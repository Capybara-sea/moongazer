// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useState } from "react"
import { useRoute } from "@/lib/route"
import { useSubpageScroll } from "@/lib/useSubpageScroll"
import { AchievementsPage } from "./AchievementsPage"
import { AnecdotesPage } from "./AnecdotesPage"
import { ArcanaPage } from "./ArcanaPage"
import { CollectionHome } from "./CollectionHome"
import { CookingPage } from "./CookingPage"
import { FishingPage } from "./FishingPage"
import { FurnishingCodexPage } from "./FurnishingCodexPage"
import { FurnishingPage } from "./FurnishingPage"
import { PARTS } from "./parts"
import { QuestsPage } from "./QuestsPage"
import { SpincrystalsPage } from "./SpincrystalsPage"

/**
 * The overview of the collection, or one part of it at #/collection/<part>.
 * The page stays mounted while others are shown, so it keeps its own part
 * rather than reading the route of whatever page is in front.
 */
export function CollectionPage() {
  const route = useRoute()
  const [part, setPart] = useState(route.page === "collection" ? route.param : undefined)
  if (route.page === "collection" && route.param !== part) setPart(route.param)
  useSubpageScroll("collection", part)
  if (part === PARTS.achievements) return <AchievementsPage />
  if (part === PARTS.anecdotes) return <AnecdotesPage />
  if (part === PARTS.furnishings) return <FurnishingPage />
  if (part === PARTS.spincrystals) return <SpincrystalsPage />
  if (part === PARTS.cooking) return <CookingPage />
  if (part === PARTS.furnishingCodex) return <FurnishingCodexPage />
  if (part === PARTS.fishing) return <FishingPage />
  if (part === PARTS.arcana) return <ArcanaPage />
  if (part === PARTS.quests) return <QuestsPage />
  return <CollectionHome />
}
