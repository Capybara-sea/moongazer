// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { lang } from "@/i18n"
import { call, isOneOf, isRecord, protocolError } from "./shared"

export type ScreenTarget = {
  character: string
  slot: string
  set: string
  main: [string, string]
  substats: [string, string][]
}
const states = [
  "noPanel",
  "bag",
  "wrongCharacter",
  "incomplete",
  "noButton",
  "ready",
  "clicked",
] as const
export type Inspection = { status: (typeof states)[number]; index: number | null }

export async function cancelArtifactInspection() {
  await call("cancel_artifact_inspection", {})
}

export async function inspectArtifact(
  targets: ScreenTarget[],
  apply: number | null,
  loginAt: number | null,
): Promise<Inspection> {
  const result = await call("inspect_artifact", {
    targets,
    loginAt,
    english: lang === "en",
    apply,
  })
  if (
    isRecord(result) &&
    typeof result.status === "string" &&
    isOneOf(states, result.status) &&
    (result.index === null ||
      (typeof result.index === "number" &&
        Number.isInteger(result.index) &&
        result.index >= 0 &&
        result.index < targets.length))
  ) {
    return { status: result.status, index: result.index }
  }
  throw protocolError("artifact inspection")
}
