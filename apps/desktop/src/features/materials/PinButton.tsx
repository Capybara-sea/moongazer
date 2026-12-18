// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Pin } from "lucide-react"
import { Tip } from "@/components/Tip"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

const t = text.materials

type Props = {
  pinned: boolean
  onPress: () => void
  /** Where it sits on its card. */
  className: string
  /** Its colors, pinned or not; one not pinned shows on the card's hover or focus only. */
  tone: string
}

/** A card's pin, in a corner of it: a sibling of the card's button, not inside it. */
export function PinButton({ pinned, onPress, className, tone }: Props) {
  return (
    <Tip content={pinned ? t.unpin : t.pin} className={cn("absolute", className)}>
      <Button
        variant="ghost"
        isIconOnly
        aria-label={pinned ? t.unpin : t.pin}
        aria-pressed={pinned}
        onPress={onPress}
        className={cn(
          "btn-xs min-w-0 transition-opacity",
          tone,
          !pinned &&
            "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[focus-visible=true]:opacity-100",
        )}
      >
        {/* Sized by class: the button sets its icons to 16 px. */}
        <Pin aria-hidden className="size-3.5" fill={pinned ? "currentColor" : "none"} />
      </Button>
    </Tip>
  )
}
