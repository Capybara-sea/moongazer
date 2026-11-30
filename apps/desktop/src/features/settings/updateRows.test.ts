// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { text } from "@/i18n"
import { BackendError, parseProbes } from "@/lib/backend"
import { sourcesFor } from "@/stores/updateStore"
import { formatSpeed, probeLine } from "./updateRows"

const t = text.settings

describe("update sources", () => {
  it("checks the mirror first for the Chinese interface, GitHub first for the English one", () => {
    expect(sourcesFor("auto", "zh")).toEqual(["cnb", "github"])
    expect(sourcesFor("auto", "en")).toEqual(["github", "cnb"])
  })

  it("checks only the source picked", () => {
    expect(sourcesFor("github", "zh")).toEqual(["github"])
    expect(sourcesFor("cnb", "en")).toEqual(["cnb"])
  })
})

describe("connection test", () => {
  const reached = { source: "cnb", version: "0.4.4", millis: 230, speed: 3 << 20, error: null }

  it("reads what each source answered, and nothing else", () => {
    expect(parseProbes([reached])).toEqual([reached])
    expect(() => parseProbes([{ ...reached, source: "gitee" }])).toThrow(BackendError)
    expect(() => parseProbes({ probes: [] })).toThrow(BackendError)
  })

  it("writes speeds in KB/s under a megabyte, else MB/s", () => {
    expect(formatSpeed(80 * 1024)).toBe("80 KB/s")
    expect(formatSpeed(100)).toBe("1 KB/s")
    expect(formatSpeed(1.5 * (1 << 20))).toBe("1.5 MB/s")
  })

  it("says what failed: the source, or only its download", () => {
    const github = t.updateRoutes.github
    expect(probeLine({ ...reached, source: "github", version: null, error: "timed out" })).toBe(
      t.probeFailed(github, "timed out"),
    )
    expect(probeLine({ ...reached, source: "github", speed: null, error: "403" })).toBe(
      t.probeNoDownload(github, "0.4.4", "403"),
    )
    expect(probeLine({ ...reached, source: "cnb" })).toBe(
      t.probeOk(t.updateRoutes.cnb, "0.4.4", "230", "3.0 MB/s"),
    )
  })
})
