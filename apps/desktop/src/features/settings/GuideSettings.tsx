// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Row } from "@/components/SettingRow"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"
import { GUIDE_SITES } from "@/lib/backend"
import { useGuideStore } from "@/stores/guideStore"
import { Section } from "./parts"

/** Which sites get a guide search button on achievements, quests and anecdotes. */
export function GuideSettings() {
  const sites = useGuideStore(s => s.sites)
  const t = text.settings
  return (
    <Section title={t.guideSources}>
      {GUIDE_SITES.map(site => (
        <Row key={site} title={t.guideNames[site]}>
          <Switch
            label={t.guideNames[site]}
            checked={sites.includes(site)}
            onChange={on => useGuideStore.getState().setEnabled(site, on)}
          />
        </Row>
      ))}
    </Section>
  )
}
