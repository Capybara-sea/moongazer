// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { text } from "@/i18n"
import type { LaunchGrant, LaunchGrantFailure } from "@/lib/backend/launcher"

const t = text.launcher

function reason({ kind, message }: LaunchGrantFailure) {
  if (kind === "folder") return t.grantReasons.folder(message ?? "")
  if (kind === "unprotected") return t.grantReasons.unprotected
  if (kind === "authorize") return t.grantReasons.authorize
  if (kind === "task") return t.grantReasons.task
  if (kind === "refused") return t.grantReasons.refused
  return message ?? kind
}

/** What the switch's row says under its hint: how the next launch goes, or why one still asked. */
export function launchGrantLines(
  grant: LaunchGrant | null,
  error: (LaunchGrantFailure & { on: boolean }) | null,
  hasGame: boolean,
): { detail: string | null; error: string | null } {
  if (!grant) return { detail: null, error: null }
  if (!grant.available) return { detail: text.settings.grantUnavailable, error: null }
  const failure = grant.on ? grant.failure : null
  let detail: string | null = null
  if (!grant.on && !hasGame) detail = t.grantNoGame
  else if (grant.state && !failure) detail = t.grantStates[grant.state]
  let shown: string | null = null
  if (error?.kind === "declined") shown = error.on ? t.grantDeclined : text.settings.grantDeclined
  else if (error?.kind === "busy") shown = t.running
  else if (error?.kind === "storage") shown = t.storage
  else if (error?.kind === "noGame") shown = t.grantNoGame
  else if (error) {
    shown = text.withReason(error.on ? t.grantFailed : text.settings.grantFailed, reason(error))
  } else if (failure?.kind === "unprotected") {
    shown = grant.state === "missing" ? t.grantUnprotected : t.grantUnprotectedLeft
  } else if (failure) shown = text.withReason(t.grantAsked, reason(failure)) + t.grantAskedNext
  return { detail, error: shown }
}
