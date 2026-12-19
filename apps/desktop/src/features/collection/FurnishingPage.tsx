// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo } from "react"
import { Segmented } from "@/components/Segmented"
import { TabFrame } from "@/components/TabFrame"
import { furnishingView } from "@/domain/furnishing"
import { codexView } from "@/domain/furnishingCodex"
import { text } from "@/i18n"
import { navigate } from "@/lib/route"
import { useCurrentAccount } from "@/stores/accountStore"
import { type FurnishingTab, useRealmListStore } from "@/stores/realmListStore"
import { codexLine, FurnishingCodexTab } from "./FurnishingCodexTab"
import { FurnishingSetsTab } from "./FurnishingSetsTab"
import { AccountNotices, PARTS, PageHead } from "./parts"

const t = text.collection.furnishing
const TABS = ["sets", "codex"] as const
const ID_BASE = "furnishing-tab"

/** Each tab's part of the route, so that both keep their own link. */
export const TAB_PARTS = { sets: PARTS.furnishings, codex: PARTS.furnishingCodex } as const

/**
 * The furnishings: the gift sets and the archive of every furnishing, as tabs of one page, which
 * sit in the header's slot. The header stays put as they switch: the archive says its two counts
 * in the gray line; the sets' three show as tiles at the top of their tab.
 */
export function FurnishingPage({ tab }: { tab: FurnishingTab }) {
  useEffect(() => {
    useRealmListStore.getState().setTab(tab)
  }, [tab])
  const { account } = useCurrentAccount()
  const sets = useMemo(
    () =>
      account?.collections?.furnishingSets === undefined ? undefined : furnishingView(account),
    [account],
  )
  const codex = useMemo(() => (account ? codexView(account) : undefined), [account])
  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHead
        back
        title={t.title}
        line={tab === "sets" ? [text.furnishingPage.scope] : codex && codexLine(codex)}
      >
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
        render={of =>
          of === "sets" ? <FurnishingSetsTab view={sets} /> : <FurnishingCodexTab view={codex} />
        }
      />
    </div>
  )
}
