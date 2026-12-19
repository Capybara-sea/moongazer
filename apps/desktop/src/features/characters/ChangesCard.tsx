// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CardHeader } from "@/components/CardHeader"
import { LabeledText } from "@/components/Delta"
import { EmptyLine } from "@/components/EmptyState"
import { Panel } from "@/components/Panel"
import { text } from "@/i18n"
import type { Labeled } from "@/lib/format"

const t = text.characterDetail

/** The changes since the previous snapshot; null when there is none to compare with. */
export function ChangesCard({ changes }: { changes: Labeled[] | null }) {
  return (
    <Panel aria-label={t.changes} className="gap-1 px-4 py-4">
      <CardHeader title={t.changes} />
      {changes && changes.length > 0 ? (
        <ul className="flex flex-col gap-1.5 text-[13px]">
          {changes.map(line => (
            <li key={line.label} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 flex-none rounded-full bg-accent" />
              <span className="tabular">
                <LabeledText item={line} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine className="px-0">{changes ? t.noChanges : t.noPrevious}</EmptyLine>
      )}
    </Panel>
  )
}
