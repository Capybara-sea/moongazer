// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useState } from "react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { Segmented } from "@/components/Segmented"
import { latestKept } from "@/domain/accounts"
import { summarizeAll } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatDateTime, maskUid } from "@/lib/format"
import { navigate, useRoute } from "@/lib/route"
import { accountName, useAccountStore, useCurrentAccount } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useWishStore } from "@/stores/wishStore"
import { BannersView } from "./BannersView"
import { EmptyWishes } from "./EmptyWishes"
import { HistoryView } from "./HistoryView"
import { fateOf } from "./items"
import { NoticeBar, RecordsView } from "./RecordsView"
import { WishCalc } from "./WishCalc"

const t = text.wishes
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
  const currentUid = current.snapshot?.uid ?? null
  const masked = useAppearanceStore(s => s.maskUid)
  const wishUids = useWishStore(s => s.wishUids)
  const pickedUid = useWishStore(s => s.pickedUid)
  const uid = pickedUid ?? currentUid ?? wishUids[0] ?? null
  const group = useAccountStore(s =>
    uid === null ? undefined : s.accounts.find(g => g.uid === uid),
  )
  const snapshot = uid === currentUid ? current.snapshot : group && latestKept(group)
  const entry = useAccountStore(s => (snapshot ? s.entries[snapshot.id] : undefined))
  const account =
    uid === currentUid ? current.account : entry?.status === "ready" ? entry.account : undefined
  const knownName = useAccountStore(s => group && accountName(s.accounts, s.names, group.token))
  const name = knownName ?? (uid === null ? undefined : `UID ${masked ? maskUid(uid) : uid}`)
  const records = useWishStore(s => s.records)
  const status = useWishStore(s => s.status)
  const storeUid = useWishStore(s => s.uid)
  const error = useWishStore(s => s.error)
  useEffect(() => {
    if (route.page === "wishes")
      void useWishStore
        .getState()
        .refreshUids()
        .catch(() => {})
  }, [route.page])
  useEffect(() => {
    if (uid !== null) void useWishStore.getState().load(uid)
  }, [uid])
  const ready = status === "ready" && storeUid === uid && uid !== null
  const pools = useMemo(() => summarizeAll(ready ? records : []), [ready, records])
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
  const hasRecords = ready && records.length > 0
  const hasUnknownRanks = ready && records.some(record => record.rank === 0)
  const options = wishUids.map(value => ({
    value: String(value),
    label: `UID ${masked ? maskUid(value) : value}`,
  }))
  if (currentUid !== null) options.unshift({ value: "follow", label: text.hutao.followAccount })
  const value = pickedUid ?? (currentUid === null ? uid : null)

  return (
    // The history's table takes the height left in the window and scrolls on its own.
    <div
      className={cn(
        "mx-auto flex max-w-[1240px] flex-col gap-4 p-6",
        view === "history" && "h-full",
      )}
    >
      {/* The same header in every view, with the title giving way, so the views never move;
          a view's own buttons are in the view. */}
      <header className="flex items-center gap-5">
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate font-semibold text-[20px] leading-[1.3]">{t.views[view]}</h1>
          {subtitle && <span className="truncate text-[12px] text-muted tabular">{line}</span>}
        </div>
        <Segmented
          label={t.viewLabel}
          value={view}
          options={VIEWS.map(v => ({ value: v, label: t.views[v] }))}
          onPick={v => navigate("wishes", v === "records" ? undefined : v)}
        />
      </header>
      {options.length > 1 && (
        <LabeledSelect
          label={text.hutao.wishAccount}
          value={value === null ? "follow" : String(value)}
          options={options}
          onChange={choice =>
            useWishStore.getState().pickUid(choice === "follow" ? null : Number(choice))
          }
          className="self-start"
        />
      )}
      {uid === null && <Notice title={current.snapshot ? t.noUid : t.noAccount} />}
      {hasUnknownRanks && (view === "records" || view === "predict") && (
        <Notice title={text.hutao.rankWarning} />
      )}
      {status === "failed" && storeUid === uid && (
        <Notice title={t.loadFailed} detail={error ?? ""} />
      )}
      {view === "records" && ready && !hasRecords && uid !== null && (
        <>
          <NoticeBar uid={uid} />
          <EmptyWishes uid={uid} />
        </>
      )}
      {view === "records" && hasRecords && uid !== null && (
        <RecordsView
          key={uid}
          uid={uid}
          name={name ?? String(uid)}
          records={records}
          pools={pools}
          snapshot={snapshot}
          account={account}
        />
      )}
      {/* Kept while other views are shown, so its targets and edits stay; a new account starts it over. */}
      {ready && uid !== null && (
        <div hidden={view !== "predict"}>
          <WishCalc
            key={uid}
            pools={pools}
            account={account}
            fate={fateOf(pools, account, snapshot).points}
          />
        </div>
      )}
      {view === "banners" && <BannersView records={ready ? records : []} />}
      {view === "history" && <HistoryView account={account} />}
    </div>
  )
}
