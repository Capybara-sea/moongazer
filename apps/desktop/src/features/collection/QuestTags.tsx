// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Circle, CircleCheck } from "lucide-react"
import { tagClass } from "@/components/Tag"
import { useTip } from "@/components/Tip"
import type { QuestRow } from "@/domain/quests"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { navigate } from "@/lib/route"
import { useAchievementListStore } from "@/stores/achievementListStore"
import { PARTS } from "./parts"

const t = text.questPage

type Props = { title: string; achievements: NonNullable<QuestRow["achievements"]> }

/** How many of the entry's achievements are done, which ones in its tip; opens them. */
export function AchievementsTag({ title, achievements }: Props) {
  const read = achievements.every(a => a.done !== undefined)
  const label = read
    ? t.achievements(achievements.filter(a => a.done).length, achievements.length)
    : t.achievementCount(achievements.length)
  const tip = useTip<HTMLButtonElement>(
    <>
      <ul className="flex flex-col gap-1">
        {achievements.map(({ info, done }) => (
          <li key={info.id} className="flex items-center gap-1.5">
            {done !== undefined &&
              (done ? (
                <CircleCheck aria-hidden className="size-3.5 flex-none text-(--ok)" />
              ) : (
                <Circle aria-hidden className="size-3.5 flex-none text-muted" />
              ))}
            <span>{info.title}</span>
            {done !== undefined && (
              <span className="ml-auto flex-none pl-2 text-muted">
                {done ? t.status.done : t.status.todo}
              </span>
            )}
          </li>
        ))}
      </ul>
      <span className="text-muted">{t.openAchievements}</span>
    </>,
  )
  return (
    <button
      {...tip.props}
      type="button"
      onClick={() => {
        useAchievementListStore.getState().find(title)
        navigate("collection", PARTS.achievements)
      }}
      className={cn(
        tagClass(),
        "relative cursor-pointer tabular transition-colors duration-150 hover:bg-default hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
      )}
    >
      {label}
      {tip.bubble}
    </button>
  )
}
