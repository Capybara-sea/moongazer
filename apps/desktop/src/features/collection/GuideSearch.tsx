// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { guideLogos } from "@/components/GuideLogos"
import { useTip } from "@/components/Tip"
import { text } from "@/i18n"
import { type GuideSite, openGuideSearch, toBackendError } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { useGuideStore } from "@/stores/guideStore"

type Props = {
  kind: "achievement" | "quest" | "anecdote"
  title: string
  /** A quest may need the act or parent quest in the query. */
  keyword?: string
  className?: string
}

export function GuideSearch({ className, ...props }: Props) {
  const sites = useGuideStore(s => s.sites)
  if (!sites.length) return null
  return (
    <span className={cn("relative inline-flex flex-none items-center gap-0.5", className)}>
      {sites.map(site => (
        <GuideButton key={site} site={site} {...props} />
      ))}
    </span>
  )
}

type ButtonProps = Omit<Props, "className"> & { site: GuideSite }

function query({ kind, site, title, keyword }: ButtonProps) {
  if (kind === "anecdote") return text.anecdotePage.guideKeyword(title, site === "bilibili")
  if (kind === "achievement" && (site === "miyoushe" || site === "hoyolab")) {
    return text.achievementPage.guideKeyword(title)
  }
  return text.collection.searchKeyword(keyword ?? title)
}

export function GuideButton(props: ButtonProps) {
  const { site, title } = props
  const label = text.collection.searchGuide[site](title)
  const tip = useTip<HTMLButtonElement>(label)
  return (
    <button
      {...tip.props}
      type="button"
      aria-label={label}
      onClick={() => {
        openGuideSearch(site, query(props)).catch((error: unknown) => {
          toast(text.collection.searchFailed, {
            description: toBackendError(error).message,
            variant: "danger",
            timeout: 0,
          })
        })
      }}
      className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] text-muted transition-colors duration-150 hover:bg-default/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none"
    >
      {guideLogos[site]}
      {tip.bubble}
    </button>
  )
}
