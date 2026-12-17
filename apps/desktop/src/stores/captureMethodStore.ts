// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { toBackendError } from "@/lib/backend"
import {
  type CaptureMethod,
  checkNpcap,
  getSyncSettings,
  installNpcap,
  type NpcapStep,
  setCaptureMethod,
} from "@/lib/backend/sync"

type CaptureMethodState = {
  /** Null until read. */
  method: CaptureMethod | null
  npcapInstalled: boolean
  /** Npcap captures only with administrator rights on this PC. */
  npcapAdminOnly: boolean
  /** Why the setting could not be read or saved. */
  error: string | null
  /** The Npcap install under way, by step; null when none is. */
  installing: NpcapStep | null
  /** Why the last install did not finish: the backend's error kind, and its message. */
  installError: { kind: string; message: string } | null
  load: () => Promise<void>
  setMethod: (method: CaptureMethod) => Promise<void>
  install: () => Promise<void>
  setInstallStep: (step: NpcapStep) => void
  /** Looks again whether Npcap is installed, as when the player installs it by hand. */
  recheck: () => Promise<void>
}

/** Whether sync turns on without administrator permission; false until read. */
export const needsNoPermission = (s: CaptureMethodState) =>
  s.method === "npcap" && !s.npcapAdminOnly

export const useCaptureMethodStore = create<CaptureMethodState>((set, get) => ({
  method: null,
  npcapInstalled: false,
  npcapAdminOnly: false,
  error: null,
  installing: null,
  installError: null,

  async load() {
    try {
      const { captureMethod: method, npcapInstalled, npcapAdminOnly } = await getSyncSettings()
      set({ method, npcapInstalled, npcapAdminOnly, error: null })
    } catch (error) {
      set({ error: toBackendError(error).message })
    }
  },

  async setMethod(method) {
    const before = get().method
    set({ method, error: null })
    try {
      await setCaptureMethod(method)
    } catch (error) {
      set({ method: before, error: toBackendError(error).message })
    }
  },

  async install() {
    if (get().installing) return
    set({ installing: "downloading", installError: null })
    try {
      await installNpcap()
      await get().load()
    } catch (error) {
      const { kind, message } = toBackendError(error)
      set({ installError: { kind, message } })
    }
    set({ installing: null })
  },

  setInstallStep(step) {
    if (get().installing) set({ installing: step })
  },

  async recheck() {
    try {
      if (!(await checkNpcap())) return
      set({ installError: null })
      await get().load()
    } catch {
      // Looked at again on the next round.
    }
  },
}))
