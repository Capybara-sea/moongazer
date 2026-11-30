// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { Panel } from "@/components/Panel"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { SubpageNav } from "./subpages"

type Item = (typeof text.faq.items)[number]

/** Questions users run into, each opened on its own. */
export function FaqPage() {
  const root = useRef<HTMLDivElement>(null)
  // The page would otherwise open at About's scroll position.
  useLayoutEffect(() => {
    root.current?.scrollIntoView({ block: "start" })
  }, [])
  return (
    <div ref={root} className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <SubpageNav title={text.faq.title} />
      <Panel aria-label={text.faq.title} className="gap-0 pt-2 pb-1.5">
        <ul>
          {text.faq.items.map((item, index) => (
            <Question key={item.question} item={item} first={index === 0} />
          ))}
        </ul>
      </Panel>
    </div>
  )
}

function Question({ item, first }: { item: Item; first: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={cn(!first && "border-(--separator) border-t")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-[8px] px-2 py-2.5 text-left transition-colors duration-150 hover:bg-default/60 motion-reduce:transition-none"
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 flex-none text-muted transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
        <span className="min-w-0 font-medium text-sm">{item.question}</span>
      </button>
      {open && (
        <div
          data-rise
          className="flex select-text flex-col gap-2 pb-3 pl-5.5 text-[13px] text-muted leading-[1.7]"
        >
          {item.answer.map(part =>
            typeof part === "string" ? (
              <p key={part}>{part}</p>
            ) : (
              <ol key={part[0]} className="list-decimal pl-5">
                {part.map(step => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ),
          )}
        </div>
      )}
    </li>
  )
}
