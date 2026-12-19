// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { Search } from "lucide-react"
import { useTip } from "@/components/Tip"
import { text } from "@/i18n"
import { openVideoSearch, toBackendError } from "@/lib/backend"

const t = text.collection

type Props = {
  title: string
  /** What is searched for after the game's name, where the title alone does not find it. */
  keyword?: string
}

/** Opens a video search for an achievement or a quest in the browser. */
export function VideoSearchButton({ title, keyword = title }: Props) {
  const label = t.searchVideo(title)
  const tip = useTip<HTMLButtonElement>(label)
  return (
    <button
      {...tip.props}
      type="button"
      aria-label={label}
      onClick={() => {
        openVideoSearch(t.searchKeyword(keyword)).catch((error: unknown) => {
          toast(t.searchFailed, {
            description: toBackendError(error).message,
            variant: "danger",
            timeout: 0,
          })
        })
      }}
      className="relative flex size-5 flex-none cursor-pointer items-center justify-center self-center rounded-[6px] text-muted transition-colors duration-150 hover:bg-default/60 hover:text-foreground motion-reduce:transition-none"
    >
      <Search size={13} aria-hidden />
      {tip.bubble}
    </button>
  )
}
