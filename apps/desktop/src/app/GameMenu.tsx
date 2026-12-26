// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CircleDot, Disc3, Gamepad2, LayoutDashboard, Sparkles, Users } from "lucide-react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { gameView, gameViews } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { Game } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import { navigate, useRoute } from "@/lib/route"

const t = text.games
const options = [
  { value: "home", label: t.genshin },
  { value: "hsr", label: t.hsr.title },
  { value: "zzz", label: t.zzz.title },
]
const icons = {
  overview: LayoutDashboard,
  characters: Users,
  weapons: CircleDot,
  gear: Disc3,
  pulls: Sparkles,
}

export function GamePicker({ game }: { game?: Game }) {
  return (
    <LabeledSelect
      label={t.game}
      mark={<Gamepad2 aria-hidden size={16} className="shrink-0 text-muted" />}
      className="mb-2 w-full shrink-0"
      value={game ?? "home"}
      options={options}
      onChange={value => {
        if (value === "home" || value === "hsr" || value === "zzz") navigate(value)
      }}
    />
  )
}

export function GameMenu({ game }: { game: Game }) {
  const active = gameView(useRoute().param)
  return (
    <div className="flex flex-col gap-0.5">
      <span className="px-3 pt-3 pb-1 text-[11px] text-muted tracking-[0.08em]">
        {text.nav.accountGroup}
      </span>
      {gameViews.map(key => {
        const Icon = icons[key]
        return (
          <button
            key={key}
            type="button"
            aria-current={active === key ? "page" : undefined}
            onClick={() => navigate(game, key)}
            className={cn(
              "flex h-9 cursor-pointer items-center gap-2.5 rounded-[6px] px-3 text-left text-sm transition-colors",
              active === key
                ? "bg-(--accent-soft) font-medium text-foreground"
                : "text-muted hover:bg-default/60",
            )}
          >
            <Icon size={17} aria-hidden className="shrink-0" />
            {t[game][key]}
          </button>
        )
      })}
    </div>
  )
}
