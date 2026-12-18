// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { EmptyState } from "@/components/EmptyState"
import { Notice } from "@/components/Notice"
import { Segmented } from "@/components/Segmented"
import { SnapshotLine } from "@/components/SnapshotLine"
import { TabFrame } from "@/components/TabFrame"
import { Tag } from "@/components/Tag"
import type { Account } from "@/domain/account"
import type { GearData } from "@/domain/gear"
import { useEmptyBody } from "@/features/overview/emptyBody"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useGearStore } from "@/stores/gearStore"
import { GEAR_VIEWS, useGearViewStore } from "@/stores/gearViewStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { useGear } from "@/stores/useGear"
import { BuildsView } from "./BuildsView"
import { ExperimentalDialog } from "./ExperimentalDialog"
import { LevellingView } from "./LevellingView"
import { PriorityView } from "./PriorityView"
import { TeamView } from "./TeamView"
import { ValueView } from "./ValueView"

const t = text.gear
const ID_BASE = "gear"

/**
 * The gear page: the header, then its tabs. Every character's best artifacts, the tiers
 * characters pick them by, the artifacts worth levelling, each artifact by its value, and the
 * builds characters are geared by.
 */
export function GearPage() {
  const snapshots = useSnapshotStore(s => s.snapshots)
  const loadError = useSnapshotStore(s => s.loadError)
  const emptyBody = useEmptyBody()
  const { snapshot, entry, account } = useCurrentAccount()
  const gear = useGear()
  const error = useGearStore(s => s.error)
  const saveError = useGearStore(s => s.saveError)
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
          <Tag tone="warn">{t.experimental.tag}</Tag>
        </div>
        {account && snapshot && <SnapshotLine snapshot={snapshot} parts={[subtitle(account)]} />}
      </div>
      <ExperimentalDialog />
      {loadError && !snapshots && (
        <Notice tone="err" title={text.overview.loadFailed} detail={loadError} />
      )}
      {snapshots?.length === 0 && <Notice title={text.overview.emptyTitle} detail={emptyBody} />}
      {snapshot && (!snapshot.hasRaw || entry?.status === "summaryOnly") && (
        <Notice title={text.snapshot.summaryOnly} />
      )}
      {entry?.status === "failed" && (
        <Notice tone="err" title={text.snapshot.loadFailed} detail={entry.message} />
      )}
      {snapshot && snapshot.uid === null && <Notice title={t.noUid} />}
      {error && <Notice tone="err" title={t.loadFailed} detail={error} />}
      {saveError && <Notice tone="err" title={t.saveFailed} detail={saveError} />}
      {account &&
        (account.artifacts.length === 0 ? (
          <EmptyState>{t.empty}</EmptyState>
        ) : (
          <Views account={account} gear={gear} />
        ))}
    </div>
  )
}

/** The tabs and the one shown. */
function Views({ account, gear }: { account: Account; gear: GearData }) {
  const view = useGearViewStore(s => s.view)
  return (
    <>
      <div className="flex">
        <Segmented
          mode="tab"
          idBase={ID_BASE}
          label={t.viewLabel}
          value={view}
          options={GEAR_VIEWS.map(value => ({ value, label: t.views[value] }))}
          onPick={useGearViewStore.getState().setView}
        />
      </div>
      <TabFrame
        value={view}
        order={GEAR_VIEWS}
        idBase={ID_BASE}
        panelClassName="flex flex-col gap-4"
        render={of =>
          of === "team" ? (
            <TeamView account={account} gear={gear} />
          ) : of === "priority" ? (
            <PriorityView account={account} gear={gear} />
          ) : of === "levelling" ? (
            <LevellingView account={account} gear={gear} />
          ) : of === "value" ? (
            <ValueView account={account} gear={gear} />
          ) : (
            <BuildsView account={account} gear={gear} />
          )
        }
      />
    </>
  )
}

function subtitle({ artifacts }: Account) {
  const equipped = artifacts.filter(artifact => artifact.location !== "").length
  return text.artifacts.summary(formatNumber(equipped), formatNumber(artifacts.length))
}
