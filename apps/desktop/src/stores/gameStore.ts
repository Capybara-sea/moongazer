// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { text } from "@/i18n"
import {
  cancelDiscScan,
  exportGameScan,
  latestDiscScan,
  openDiscScanner,
  type ScanItem,
} from "@/lib/backend/gameScan"
import {
  deleteGameProfile,
  exportGameHistory,
  type Game,
  type GameProfile,
  type GameSyncStatus,
  gameProfiles,
  gameSyncStatus,
  importGameFile,
  type PickedGameFile,
  pickGameFile,
  stopGameSync,
} from "@/lib/backend/games"
import { toBackendError } from "@/lib/backend/shared"
import { formatDate } from "@/lib/format"

type State = {
  profiles: GameProfile[]
  uid?: number
  busy: boolean
  loaded: boolean
  preview?: PickedGameFile
  scanning?: boolean
  items: (ScanItem & { rowId: string })[]
  error?: string
  message?: string
  filters: Record<string, string>
  sync?: GameSyncStatus
  syncError?: string
}
type Store = Record<Game, State> & {
  update: (game: Game, change: Partial<State>) => void
  load: (game: Game) => Promise<void>
  scanDiscs: () => Promise<void>
  cancelDiscs: () => Promise<void>
  exportScan: (game: Game) => Promise<void>
  pick: (game: Game) => Promise<void>
  save: (game: Game, index: number, uid: number, watch?: boolean) => Promise<void>
  refreshSync: (game: Game) => Promise<void>
  stop: (game: Game) => Promise<void>
  exportHistory: (game: Game, uid: number) => Promise<void>
  remove: (game: Game, uid: number) => Promise<void>
}
const t = text.games

function failure(error: unknown) {
  const kind = toBackendError(error).kind
  switch (kind) {
    case "scannerPackage":
    case "scannerStart":
    case "noScan":
    case "incompleteScan":
      return t[kind]
    case "read":
      return t.readError
    case "missingGame":
      return t.missingGame
    case "invalidFile":
      return t.invalid
    case "invalidUid":
      return t.invalidUid
    case "changed":
      return t.changed
    case "save":
      return text.wishes.notice.exportFailed
    default:
      return t.storageError
  }
}

function empty(): State {
  return { profiles: [], items: [], busy: false, loaded: false, filters: {} }
}

export const useGameStore = create<Store>((set, get) => {
  async function run(game: Game, action: () => Promise<Partial<State>>) {
    if (get()[game].busy) return
    get().update(game, { busy: true, error: undefined, message: undefined })
    try {
      get().update(game, await action())
    } catch (error) {
      get().update(game, { error: failure(error) })
    } finally {
      get().update(game, { busy: false })
    }
  }
  return {
    hsr: empty(),
    zzz: empty(),
    update(game, change) {
      set(state => ({ ...state, [game]: { ...state[game], ...change } }))
    },
    load(game) {
      return run(game, async () => ({ profiles: await gameProfiles(game), loaded: true }))
    },
    pick(game) {
      return run(game, async () => ({ preview: (await pickGameFile(game)) ?? undefined }))
    },
    scanDiscs() {
      return run("zzz", async () => {
        if (get().zzz.preview || !(await openDiscScanner())) return {}
        get().update("zzz", { scanning: true })
        try {
          return { preview: (await latestDiscScan()) ?? undefined }
        } finally {
          get().update("zzz", { scanning: false })
        }
      })
    },
    async cancelDiscs() {
      try {
        await cancelDiscScan()
      } catch (error) {
        get().update("zzz", { error: failure(error) })
      }
    },
    exportScan(game) {
      return run(game, async () => {
        const { items, preview } = get()[game]
        if (!items.length || preview) return {}
        const saved = await exportGameScan(
          game,
          items.map(({ rowId: _id, ...rest }) => rest),
        )
        return saved ? { preview: saved, items: [] } : {}
      })
    },
    save(game, index, uid, watch = false) {
      return run(game, async () => {
        const file = get()[game].preview
        const account = file?.accounts[index]
        if (!file || !account) return {}
        if (account.screen && watch) return { error: t.scanReplace }
        const added = await importGameFile(game, file.ticket, index, uid, watch)
        get().update(game, { preview: undefined })
        const sync = watch ? await gameSyncStatus(game) : get()[game].sync
        return {
          profiles: await gameProfiles(game),
          loaded: true,
          uid,
          filters: {},
          message: account.pulls ? t.added(added, account.pulls - added) : t.saved,
          sync,
        }
      })
    },
    async refreshSync(game) {
      const before = get()[game]
      if (before.busy || !before.loaded) return
      try {
        const sync = await gameSyncStatus(game)
        const last = before.sync
        const changed = sync.revision !== (last?.revision ?? 0)
        if (
          !before.syncError &&
          !changed &&
          last?.uid === sync.uid &&
          last.phase === sync.phase &&
          last.running === sync.running
        )
          return
        const profiles = changed ? await gameProfiles(game) : before.profiles
        // A manual import or delete may have finished while this refresh was in flight.
        if (get()[game] !== before) return
        get().update(game, {
          sync,
          profiles,
          syncError: undefined,
          ...(changed ? { message: undefined } : {}),
        })
      } catch (error) {
        if (get()[game] === before) get().update(game, { syncError: failure(error) })
      }
    },
    stop(game) {
      return run(game, async () => {
        await stopGameSync(game)
        return { sync: await gameSyncStatus(game), syncError: undefined }
      })
    },
    exportHistory(game, uid) {
      return run(game, async () => {
        const fileName = text.wishes.exportName(
          game.toUpperCase(),
          formatDate(Date.now()).replaceAll("-", ""),
        )
        const saved = await exportGameHistory(game, uid, fileName)
        if (!saved) return {}
        const name = saved.path.split(/[\\/]/).at(-1) ?? fileName
        return { message: text.wishes.notice.exported(saved.count, name) }
      })
    },
    remove(game, uid) {
      return run(game, async () => {
        await deleteGameProfile(game, uid)
        const sync = get()[game].sync
        return {
          profiles: get()[game].profiles.filter(p => p.uid !== uid),
          sync: sync?.uid === uid ? undefined : sync,
          uid: undefined,
          filters: {},
        }
      })
    },
  }
})
