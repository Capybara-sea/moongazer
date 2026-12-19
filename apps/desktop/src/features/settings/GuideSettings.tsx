// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { guideLogos } from "@/components/GuideLogos"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"
import { GUIDE_SITES } from "@/lib/backend"
import { useGuideStore } from "@/stores/guideStore"
import { Section } from "./parts"

export function GuideSettings() {
  const sites = useGuideStore(s => s.sites)
  const t = text.settings
  return (
    <Section title={t.guideSources}>
      <p className="mb-3 text-[12px] text-muted">{t.guideSourcesHint}</p>
      <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
        {GUIDE_SITES.map(site => (
          <div
            key={site}
            className="flex items-center justify-between gap-6 border-(--separator) border-t py-3.5"
          >
            <span className="flex items-center gap-2.5 font-medium text-sm">
              <span className="text-muted">{guideLogos[site]}</span>
              {t.guideNames[site]}
            </span>
            <Switch
              label={t.guideNames[site]}
              checked={sites.includes(site)}
              onChange={on => useGuideStore.getState().setEnabled(site, on)}
            />
          </div>
        ))}
      </div>
    </Section>
  )
}
