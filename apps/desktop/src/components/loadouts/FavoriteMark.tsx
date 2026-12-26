// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Heart } from "lucide-react"
import { Tip } from "@/components/Tip"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"

export function FavoriteMark({ characterKey }: { characterKey: string }) {
  const mark = useLoadoutStore(s => s.settings.favorites?.[characterKey])
  if (mark !== "liked" && mark !== "favorite") return null
  const label = text.loadouts.tiers[mark]
  return (
    <Tip content={label} className="flex-none text-(--accent-text)">
      <Heart size={14} fill={mark === "favorite" ? "currentColor" : "none"} aria-label={label} />
    </Tip>
  )
}
