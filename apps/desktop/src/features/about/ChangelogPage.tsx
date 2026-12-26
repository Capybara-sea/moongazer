// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import { Tag } from "@/components/Tag"
import { text } from "@/i18n"
import { useUpdateStore } from "@/stores/updateStore"
import { APP_CHANGELOG, type ChangelogSection } from "./changelog"
import { SubpageNav, useOpenAtTop } from "./subpages"

const t = text.changelog

/** Every released version's changes, newest first, from the Chinese changelog built in. */
export function ChangelogPage() {
  const root = useOpenAtTop()
  const current = useUpdateStore(s => s.info?.version)
  return (
    <div ref={root} className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <SubpageNav title={t.title} />
      {APP_CHANGELOG.map(entry => (
        <Panel key={entry.version} aria-label={entry.version}>
          <CardHeader
            title={entry.version}
            lead={
              <>
                <span className="tabular text-[12px] text-muted">{entry.date}</span>
                {entry.version === current && <Tag tone="accent">{t.current}</Tag>}
              </>
            }
          />
          <ChangelogSections sections={entry.sections} />
        </Panel>
      ))}
    </div>
  )
}

/** A version's sections, each a title over its list of changes. */
export function ChangelogSections({ sections }: { sections: readonly ChangelogSection[] }) {
  return (
    <div className="flex select-text flex-col gap-3">
      {sections.map(section => (
        <section key={section.title} className="flex flex-col gap-1">
          <h3 className="font-semibold text-[13px]">{section.title}</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-relaxed marker:text-muted">
            {section.items.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
