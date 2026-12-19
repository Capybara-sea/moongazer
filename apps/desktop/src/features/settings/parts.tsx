// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"

type SectionProps = {
  title: string
  /** For links straight to it: #/settings/<link>. */
  link?: string
  children: ReactNode
}

export function Section({ title, link, children }: SectionProps) {
  return (
    <Panel aria-label={title} data-link={link} className="scroll-mt-6 gap-0 pt-4 pb-1.5">
      <CardHeader title={title} />
      {children}
    </Panel>
  )
}
