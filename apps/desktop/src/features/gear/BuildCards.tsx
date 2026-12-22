// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Plus } from "lucide-react"
import { GameIcon } from "@/components/GameIcon"
import { Tip } from "@/components/Tip"
import type { GearBuild } from "@/domain/gear"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { buildName, setName, setsName } from "./names"

const t = text.gear.builds
const CARD =
  "flex min-h-[52px] cursor-pointer items-center gap-2.5 rounded-[12px] border px-3 py-1.5 text-left transition-colors duration-200 hover:border-(--field-hover) focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"

type Props = {
  builds: readonly GearBuild[]
  /** The id of the one in use. */
  used: string
  onPick: (id: string) => void
  onAdd: () => void
}

/** A character's builds in a row: the one pressed is in use, and changed below. */
export function BuildCards({ builds, used, onPick, onAdd }: Props) {
  return (
    <ul aria-label={t.list} className="flex flex-wrap gap-2">
      {builds.map((build, index) => {
        const name = buildName(build)
        const isUsed = build.id === used
        const states = [isUsed && t.inUse, index === 0 && text.gear.defaultBuild]
        return (
          <li key={build.id}>
            <button
              type="button"
              aria-pressed={isUsed}
              onClick={() => onPick(build.id)}
              className={cn(
                CARD,
                "min-w-[132px]",
                isUsed
                  ? "border-(--accent) bg-(--accent-soft)"
                  : "border-border bg-surface-secondary",
              )}
            >
              {build.sets.length > 0 && (
                <Tip content={setsName(build.sets)} className="flex flex-none -space-x-2">
                  {[...new Set(build.sets)].map(key => (
                    <SetIcon key={key} setKey={key} />
                  ))}
                </Tip>
              )}
              <span className="flex min-w-0 flex-col">
                <Tip
                  whenCut
                  content={name}
                  className="max-w-[180px] truncate font-semibold text-[13px]"
                >
                  {name}
                </Tip>
                <span className="text-[12px] text-muted">
                  {states.filter(Boolean).join(" \u00b7 ") || t.use}
                </span>
              </span>
            </button>
          </li>
        )
      })}
      <li>
        <button
          type="button"
          onClick={onAdd}
          className={cn(
            CARD,
            "border-(--field-border) border-dashed text-[13px] text-muted hover:text-foreground",
          )}
        >
          <Plus aria-hidden size={14} />
          {t.add}
        </button>
      </li>
    </ul>
  )
}

const SetIcon = ({ setKey }: { setKey: string }) => (
  <span aria-hidden className="contents">
    <GameIcon
      icon={lookup("artifactSets", setKey).icon}
      label={setName(setKey)}
      className="size-8 flex-none rounded-[8px] border border-border bg-(--gold-bg) text-(--gold-fg) text-[12px]"
    />
  </span>
)
