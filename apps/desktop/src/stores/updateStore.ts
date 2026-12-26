// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { text } from "@/i18n"
import {
  type AppInfo,
  checkUpdate,
  downloadUpdate,
  getAppInfo,
  installUpdate,
  onUpdateProgress,
  probeUpdateSources,
  type SourceProbe,
  toBackendError,
  UPDATE_ROUTES,
  type UpdateInfo,
  type UpdateProgress,
  type UpdateRoute,
} from "@/lib/backend"
import { isOneOf } from "@/lib/backend/shared"
import { readStored, writeStored } from "@/lib/storage"
import { useRestartStore } from "@/stores/restartStore"

/**
 * available: a portable build in a read-only folder found a new version, to
 * download by hand.
 * ready: the new version is downloaded and goes in place on restart.
 */
export type UpdateStatus =
  | "idle"
  | "checking"
  | "upToDate"
  | "available"
  | "downloading"
  | "ready"
  | "restarting"
  | "disabled"
  | "error"

type UpdateState = {
  info: AppInfo | null
  loadError: string | null
  status: UpdateStatus
  update: UpdateInfo | null
  progress: UpdateProgress | null
  /** What went wrong, for the "error" status. */
  failed: "check" | "download" | "install" | null
  error: string | null
  autoCheck: boolean
  route: UpdateRoute
  test: SourceTest
  load: () => Promise<void>
  check: (manual?: boolean) => Promise<void>
  download: () => Promise<void>
  install: () => Promise<void>
  setAutoCheck: (on: boolean) => void
  setRoute: (route: UpdateRoute) => void
  testSources: () => Promise<void>
}

/** The connection test; kept here so one still running shows again when the page reopens. */
type SourceTest = { running: boolean; probes: SourceProbe[] | null; error: string | null }

const ROUTE_KEY = "moongazer:update:route"

function readRoute(): UpdateRoute {
  const stored = readStored(ROUTE_KEY)
  return isOneOf(UPDATE_ROUTES, stored) ? stored : "auto"
}

const AUTO_CHECK_KEY = "moongazer:update:autoCheck"
/** The first check waits until startup has settled. */
const FIRST_CHECK_MS = 5_000
const CHECK_EVERY_MS = 60 * 60 * 1000

let timer: ReturnType<typeof setTimeout> | undefined

/**
 * Whether there is a version to put in or a download page to open: also after
 * a failed install, since the downloaded version is still there.
 */
export function canInstall({ status, failed }: Pick<UpdateState, "status" | "failed">) {
  return (
    status === "ready" || status === "available" || (status === "error" && failed === "install")
  )
}

/**
 * With a version downloaded, looks for a newer one and downloads it in its
 * place, so a restart puts the newest in at once rather than one release
 * after another. Whether a version is ready to install after it. `quick`:
 * the check just before installing, which must not wait long.
 */
async function refreshReady(quick: boolean) {
  const { route, update: kept } = useUpdateStore.getState()
  let found: UpdateInfo | null
  try {
    found = await checkUpdate(route, quick)
  } catch {
    // The version downloaded still installs; the next check may reach a newer one.
    return true
  }
  if (!found || found.version === kept?.version) return true
  useUpdateStore.setState({ update: found })
  await useUpdateStore.getState().download()
  return useUpdateStore.getState().status === "ready"
}

/** Checks after `delay` and then every hour, while automatic checks are on. */
function scheduleChecks(delay: number) {
  clearTimeout(timer)
  const { autoCheck, info } = useUpdateStore.getState()
  if (!autoCheck || !info?.updatesEnabled) return
  timer = setTimeout(() => {
    void useUpdateStore.getState().check(false)
    scheduleChecks(CHECK_EVERY_MS)
  }, delay)
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  info: null,
  loadError: null,
  status: "idle",
  update: null,
  progress: null,
  failed: null,
  error: null,
  autoCheck: readStored(AUTO_CHECK_KEY) !== "off",
  route: readRoute(),
  test: { running: false, probes: null, error: null },

  async load() {
    try {
      const info = await getAppInfo()
      set({ info, status: info.updatesEnabled ? "idle" : "disabled" })
      scheduleChecks(FIRST_CHECK_MS)
    } catch (error) {
      set({ loadError: toBackendError(error).message })
    }
  },

  /** Automatic checks (manual = false) fail quietly; the next one may work. */
  async check(manual = true) {
    const { status: before, failed, error, route } = get()
    if (["checking", "downloading", "restarting"].includes(before)) return
    if (before === "ready") {
      await refreshReady(false)
      return
    }
    set({ status: "checking", failed: null, error: null })
    try {
      const update = await checkUpdate(route)
      if (!update) {
        set({ update: null, status: "upToDate" })
        return
      }
      set({ update })
      if (get().info?.updatesInPlace) await get().download()
      else set({ status: "available" })
    } catch (e) {
      const moved = get().route !== route
      if (manual && !moved)
        set({ status: "error", failed: "check", error: toBackendError(e).message })
      // A failure on a route left behind, this one or an earlier one, says
      // nothing about the route picked now.
      else if (moved && before === "error") set({ status: "idle" })
      else set({ status: before, failed, error })
    }
  },

  async download() {
    set({ status: "downloading", progress: null, failed: null, error: null })
    const unlisten = await onUpdateProgress(progress => set({ progress }))
    try {
      await downloadUpdate()
      set({ status: "ready" })
    } catch (error) {
      set({ status: "error", failed: "download", error: toBackendError(error).message })
    } finally {
      unlisten()
    }
  },

  /**
   * The app closes, puts the update in place and opens again, after a warning
   * while auto sync is connected; or the download page opens.
   */
  async install() {
    // Also an old toast's button: while checking or downloading there is no
    // version to put in yet, and a restart already under way needs no second.
    if (!canInstall(get())) return
    const put = async () => {
      if (get().info?.updatesInPlace) {
        if (!canInstall(get())) return
        // At once: the check for a newer version before it can take a while.
        set({ status: "restarting", failed: null, error: null })
        if (!(await refreshReady(true))) return
        set({ status: "restarting" })
      }
      try {
        await installUpdate()
      } catch (error) {
        set({ status: "error", failed: "install", error: toBackendError(error).message })
      }
    }
    if (!get().info?.updatesInPlace) return put()
    const { updateTitle, updateBody } = text.restart
    await useRestartStore
      .getState()
      .ask({ title: updateTitle, body: [updateBody], run: put }, false)
  },

  setRoute(route) {
    if (route === get().route) return
    writeStored(ROUTE_KEY, route)
    // A failed check was made on the other route.
    if (get().failed === "check") set({ route, status: "idle", failed: null, error: null })
    else set({ route })
  },

  async testSources() {
    if (get().test.running) return
    set({ test: { running: true, probes: null, error: null } })
    try {
      set({ test: { running: false, probes: await probeUpdateSources(), error: null } })
    } catch (error) {
      set({ test: { running: false, probes: null, error: toBackendError(error).message } })
    }
  },

  setAutoCheck(on) {
    writeStored(AUTO_CHECK_KEY, on ? "on" : "off")
    set({ autoCheck: on })
    if (on) scheduleChecks(CHECK_EVERY_MS)
    else clearTimeout(timer)
  },
}))
