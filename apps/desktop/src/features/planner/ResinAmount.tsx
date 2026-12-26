// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { GameIcon } from "@/components/GameIcon"
import { RollingNumber } from "@/components/RollingNumber"
import { materialData } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

const t = text.planner.resin
const RESIN = materialData("OriginalResin")

/**
 * Original Resin's icon, or the word for it, which takes the width it needs,
 * without the image. The image's own clear edges are its space on both sides.
 */
function ResinIcon({ className }: { className?: string }) {
  return (
    <GameIcon
      icon={RESIN.icon}
      label={RESIN.name}
      placeholder={t.unit}
      className={cn("h-4 w-auto min-w-4 font-normal not-data-image:mr-1", className)}
    />
  )
}

type Props = {
  amount: number
  /** Said after it; none when left out. */
  days?: number
  iconClass?: string
}

/** "About", the resin icon and how much, then the days that takes, muted. */
export function ResinAmount({ amount, days, iconClass }: Props) {
  return (
    <span className="tabular inline-flex items-center whitespace-nowrap text-foreground">
      <span>{t.about}</span>
      <ResinIcon className={iconClass} />
      <span>
        <RollingNumber value={amount} />
      </span>
      {days !== undefined && <span className="ml-2 text-muted">{t.shortDays(days)}</span>}
    </span>
  )
}
