// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import { Segmented } from "@/components/Segmented"
import { TabFrame } from "@/components/TabFrame"
import { text } from "@/i18n"
import { navigate } from "@/lib/route"
import { type FurnishingTab, useRealmListStore } from "@/stores/realmListStore"
import { FurnishingCodexTab } from "./FurnishingCodexTab"
import { FurnishingSetsTab } from "./FurnishingSetsTab"
import { AccountNotices, BackLink, PARTS, PageHead } from "./parts"

const t = text.collection.furnishing
const TABS = ["sets", "codex"] as const
const ID_BASE = "furnishing-tab"

/** Each tab's part of the route, so that both keep their own link. */
export const TAB_PARTS = { sets: PARTS.furnishings, codex: PARTS.furnishingCodex } as const

/** The furnishings: the gift sets and the archive of every furnishing, as tabs of one page. */
export function FurnishingPage({ tab }: { tab: FurnishingTab }) {
  useEffect(() => {
    useRealmListStore.getState().setTab(tab)
  }, [tab])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead title={t.title} line={tab === "sets" ? [text.furnishingPage.scope] : undefined}>
        <Segmented
          mode="tab"
          idBase={ID_BASE}
          label={t.tabLabel}
          value={tab}
          options={TABS.map(value => ({ value, label: t.tabs[value] }))}
          onPick={value => navigate("collection", TAB_PARTS[value])}
        />
      </PageHead>
      <AccountNotices />
      <TabFrame
        value={tab}
        order={TABS}
        idBase={ID_BASE}
        panelClassName="flex flex-col gap-4"
        render={of => (of === "sets" ? <FurnishingSetsTab /> : <FurnishingCodexTab />)}
      />
    </div>
  )
}
