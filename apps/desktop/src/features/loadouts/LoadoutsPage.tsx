// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CharacterBuild } from "@/components/loadouts/CharacterBuild"
import { CharacterPicker } from "@/components/loadouts/Gear"
import { ProfilePanel } from "@/components/loadouts/ProfilePanel"
import { Notice } from "@/components/Notice"
import { Segmented } from "@/components/Segmented"
import { SnapshotLine } from "@/components/SnapshotLine"
import { TabFrame } from "@/components/TabFrame"
import type { Account } from "@/domain/account"
import { catalog, profileFor } from "@/domain/loadouts/profiles"
import { favoriteRank } from "@/domain/loadouts/roster"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { WINDOWS } from "@/lib/platform"
import { useCurrentAccount } from "@/stores/accountStore"
import { syncOn, useCaptureStore } from "@/stores/captureStore"
import { LOADOUT_VIEWS, useLoadoutStore } from "@/stores/loadoutStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { Apply } from "./Apply"
import { OverlayPreview, OverlayToggle } from "./OverlayPreview"
import { Radar } from "./Radar"
import { Roster } from "./Roster"
import { SalvageRadar } from "./SalvageRadar"
import { Team } from "./Team"

const t = text.loadouts
export function LoadoutsPage() {
  const { account, snapshot, entry, selected } = useCurrentAccount()
  const snapshots = useSnapshotStore(s => s.snapshots)
  const error = useSnapshotStore(s => s.loadError)
  const sync = useCaptureStore(syncOn)
  return (
    <div className="flex min-w-0 flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
          {snapshot && (
            <SnapshotLine
              snapshot={snapshot}
              parts={selected === null && sync ? [t.updates] : []}
            />
          )}
        </div>
        {WINDOWS && account && <OverlayToggle />}
      </div>
      {WINDOWS && account && <OverlayPreview account={account} />}
      {error && !snapshots && <Notice tone="err" title={text.overview.loadFailed} detail={error} />}
      {snapshots?.length === 0 && (
        <>
          <Presets />
          <Notice title={text.overview.emptyTitle} detail={text.overview.emptyBody(sync)} />
        </>
      )}
      {snapshot && (!snapshot.hasRaw || entry?.status === "summaryOnly") && (
        <Notice title={text.snapshot.summaryOnly} />
      )}
      {entry?.status === "failed" && (
        <Notice tone="err" title={text.snapshot.loadFailed} detail={entry.message} />
      )}
      {account && <Main account={account} />}
    </div>
  )
}

function Presets() {
  const settings = useLoadoutStore(s => s.settings)
  const character = useLoadoutStore(s => s.character)
  if (!catalog) return <Notice title={t.unavailable} />
  const options = Object.keys(catalog.profiles)
    .map(key => ({ key }))
    .sort((a, b) =>
      lookup("characters", a.key).name.localeCompare(lookup("characters", b.key).name),
    )
  const key = character || options[0]?.key
  if (!key) return null
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <CharacterPicker
          characters={options}
          value={key}
          onChange={character => useLoadoutStore.getState().filter({ character })}
        />
        <span className="text-[12px] text-muted">{t.preview(options.length)}</span>
      </div>
      <ProfilePanel key={key} profile={profileFor(key, settings)} byScore />
    </>
  )
}

function Main({ account }: { account: Account }) {
  const view = useLoadoutStore(s => s.view)
  const key = useLoadoutStore(s => s.character)
  const ready = useLoadoutStore(s => s.ready)
  const error = useLoadoutStore(s => s.error)
  const { filter } = useLoadoutStore.getState()
  const favorites = useLoadoutStore(s => s.settings.favorites)
  const characters = [...account.characters].sort(
    (a, b) => favoriteRank(a.key, favorites) - favoriteRank(b.key, favorites) || b.level - a.level,
  )
  const roster =
    view === "reshape" && catalog
      ? [
          ...characters,
          ...Object.keys(catalog.profiles)
            .filter(key => !characters.some(c => c.key === key))
            .map(key => ({ key })),
        ]
      : characters
  const selected = characters.find(c => c.key === key) ?? characters[0]
  const target = roster.find(c => c.key === key) ?? selected
  if (!ready)
    return error ? (
      <Notice
        title={t.loadFailed}
        tone="err"
        detail={error}
        actions={
          <Button
            className="btn-s text-[12px]"
            variant="outline"
            onPress={() => {
              const { uid, follow } = useLoadoutStore.getState()
              void follow(uid)
            }}
          >
            {t.retry}
          </Button>
        }
      />
    ) : null
  if (!selected || !target)
    return (
      <>
        <Notice title={t.noCharacters} />
        {error && <Notice tone="err" title={t.saveFailed} detail={error} />}
        <Roster characters={account.characters} />
      </>
    )
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          mode="tab"
          idBase="loadouts"
          label={t.title}
          value={view}
          options={LOADOUT_VIEWS.map(value => ({ value, label: t[value] }))}
          onPick={value => filter({ view: value })}
        />
        {view !== "roster" && view !== "team" && view !== "radar" && view !== "scrap" && (
          <CharacterPicker
            characters={roster}
            value={target.key}
            onChange={character => filter({ character, review: undefined })}
          />
        )}
      </div>
      {error && view !== "character" && <Notice tone="err" title={t.saveFailed} detail={error} />}
      <TabFrame
        value={view}
        idBase="loadouts"
        order={LOADOUT_VIEWS}
        render={tab => {
          switch (tab) {
            case "roster":
              return <Roster characters={account.characters} />
            case "character":
              return <CharacterBuild account={account} character={selected} />
            case "team":
              return <Team account={account} character={selected} />
            case "scrap":
              return <SalvageRadar account={account} />
            case "radar":
            case "reshape":
              return <Radar account={account} character={target} reshape={tab === "reshape"} />
            case "apply":
              return <Apply account={account} character={selected} />
          }
        }}
      />
    </>
  )
}
