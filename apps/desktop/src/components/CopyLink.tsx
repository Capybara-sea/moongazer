// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Link } from "@heroui/react"
import { Check, Copy } from "lucide-react"
import { useEffect, useState } from "react"
import { useTip } from "@/components/Tip"
import { cn } from "@/lib/cn"

const COPIED_MS = 1500

type Props = {
  /** What the link shows and copies. */
  value: string
  /** The tip, and what is announced once copied. */
  label: string
  copiedLabel: string
  className?: string
}

/** Text as a link that copies itself; its copy icon turns to a check for a moment once copied. */
export function CopyLink({ value, label, copiedLabel, className }: Props) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  // On a wrapper: the link passes on only its own props.
  const tip = useTip<HTMLSpanElement>(label)
  const Icon = copied ? Check : Copy
  return (
    <span {...tip.props} className="inline-flex min-w-0 max-w-full align-bottom">
      <Link
        onPress={() => {
          navigator.clipboard.writeText(value).then(
            () => setCopied(true),
            () => {
              // Nothing to undo: the text is still on the page to type by hand.
            },
          )
        }}
        className={cn("min-w-0 max-w-full", className)}
      >
        <span className="truncate">{value}</span>
        <Link.Icon className={cn("ms-1 size-[0.9em]", copied && "text-(--ok) opacity-100")}>
          <Icon aria-hidden className="size-full" />
        </Link.Icon>
      </Link>
      <span aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
      {tip.bubble}
    </span>
  )
}
