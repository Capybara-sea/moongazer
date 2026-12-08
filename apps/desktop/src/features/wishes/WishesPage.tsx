// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useState } from "react"
import { Notice } from "@/components/Notice"
import { Segmented } from "@/components/Segmented"
import { TabFrame } from "@/components/TabFrame"
import { POOLS, pullsByPool, summarize } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatDateTime } from "@/lib/format"
import { navigate, useRoute } from "@/lib/route"
import { useCurrentAccount } from "@/stores/accountStore"
import { useWishStore } from "@/stores/wishStore"
import { BannersView } from "./BannersView"
import { EmptyWishes } from "./EmptyWishes"
import { HistoryView } from "./HistoryView"
import { fateOf } from "./items"
import { NoticeBar, RecordsView } from "./RecordsView"
import { WishCalc } from "./WishCalc"
import { useWishAccount } from "./wishAccount"

const t = text.wishes
const ID_BASE = "wishes-view"
const VIEWS = ["records", "predict", "banners", "history"] as const
type View = (typeof VIEWS)[number]

const isView = (value: string | undefined): value is View => VIEWS.some(v => v === value)

/**
 * The shown account's wish history at #/wishes/<view>: its records by pool,
 * what the bag's wishes likely bring, the past event banners, and every
 * banner's featured items. The page stays mounted while others are shown, so
 * it keeps its own view rather than reading the route of whatever page is in
 * front.
 */
export function WishesPage() {
  const route = useRoute()
  const [view, setView] = useState<View>("records")
  const param = route.page === "wishes" ? route.param : undefined
  if (route.page === "wishes" && (isView(param) ? param : "records") !== view) {
    setView(isView(param) ? param : "records")
  }
  const current = useCurrentAccount()
  const { uid, name, snapshot, account } = useWishAccount()
  const records = useWishStore(s => s.records)
  const ugcCount = useWishStore(s => s.ugc.length)
  const status = useWishStore(s => s.status)
  const storeUid = useWishStore(s => s.uid)
  const error = useWishStore(s => s.error)
  useEffect(() => {
    if (route.page === "wishes") void useWishStore.getState().refreshUids()
  }, [route.page])
  useEffect(() => {
    if (uid !== null) void useWishStore.getState().load(uid)
  }, [uid])
  const ready = status === "ready" && storeUid === uid && uid !== null
  const pulls = useMemo(() => pullsByPool(ready ? records : []), [ready, records])
  const pools = useMemo(() => POOLS.map(key => summarize(key, pulls[key])), [pulls])
  const first = records[0]
  const last = records.at(-1)
  const subtitle =
    ready && first && last && name
      ? t.subtitle(name, records.length, formatDate(first.time), formatDate(last.time))
      : name
  const line =
    view === "records"
      ? subtitle
      : view === "predict"
        ? snapshot && account
          ? t.calc.sub(formatDateTime(snapshot.takenAt))
          : t.calc.noBag
        : t[view].subtitle
  const hasRecords = ready && (records.length > 0 || ugcCount > 0)
  const hasUnknownRanks = ready && records.some(record => record.rank === 0)

  return (
    // The history's table takes the height left in the window and scrolls on its own.
    <div
      className={cn(
        "mx-auto flex max-w-[1240px] flex-col gap-4 p-6 max-[720px]:p-3",
        view === "history" && "h-full",
      )}
    >
      {/* The same header in every view, with the title giving way, so the views never move;
          a view's own buttons are in the view. */}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex min-w-[120px] flex-1 flex-col">
          <h1 className="truncate font-semibold text-[20px] leading-[1.3]">{t.views[view]}</h1>
          {subtitle && <span className="truncate text-[12px] text-muted tabular">{line}</span>}
        </div>
        <div className="max-w-full overflow-x-auto [scrollbar-width:thin]">
          <Segmented
            mode="tab"
            idBase={ID_BASE}
            label={t.viewLabel}
            value={view}
            options={VIEWS.map(v => ({ value: v, label: t.views[v] }))}
            onPick={v => navigate("wishes", v === "records" ? undefined : v)}
          />
        </div>
      </header>
      {uid === null && <Notice title={current.snapshot ? t.noUid : t.noAccount} />}
      {status === "failed" && storeUid === uid && (
        <Notice tone="err" title={t.loadFailed} detail={error ?? ""} />
      )}
      <TabFrame
        value={view}
        order={VIEWS}
        idBase={ID_BASE}
        // Kept while other views are shown, so its targets and edits stay.
        keep={["predict"]}
        className="flex min-h-0 flex-1 flex-col"
        panelClassName="flex min-h-0 flex-1 flex-col gap-4"
        render={shown => (
          <>
            {hasUnknownRanks && (shown === "records" || shown === "predict") && (
              <Notice tone="warn" title={text.hutao.rankWarning} />
            )}
            {shown === "records" && ready && !hasRecords && uid !== null && (
              <>
                <NoticeBar uid={uid} />
                <EmptyWishes uid={uid} />
              </>
            )}
            {shown === "records" && hasRecords && uid !== null && (
              <RecordsView
                key={uid}
                uid={uid}
                name={name ?? String(uid)}
                records={records}
                pulls={pulls}
                pools={pools}
                snapshot={snapshot}
                account={account}
              />
            )}
            {/* A new account starts it over. */}
            {shown === "predict" && ready && uid !== null && (
              <WishCalc
                key={uid}
                pools={pools}
                account={account}
                fate={fateOf(pools, account, snapshot).points}
              />
            )}
            {shown === "banners" && <BannersView records={ready ? records : []} />}
            {shown === "history" && <HistoryView account={account} />}
          </>
        )}
      />
    </div>
  )
}
