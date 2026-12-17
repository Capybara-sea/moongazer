// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { FolderOpen } from "lucide-react"
import { useEffect, useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"
import { CLIENTS, GAME_FILES } from "@/lib/backend/launcher"
import { useLauncherStore } from "@/stores/launcherStore"
import { launchGrantLines } from "./launchGrant"
import { ROW_BUTTON, Row, Section } from "./parts"

const t = text.launcher

/** Read again when a path changes and after each launch, which may have set it up or failed to. */
function LaunchGrantRow() {
  const grant = useLauncherStore(s => s.grant)
  const error = useLauncherStore(s => s.grantError)
  const busy = useLauncherStore(s => s.editing || s.launching !== null)
  const cn = useLauncherStore(s => s.status?.prefs.cn.path ?? null)
  const global = useLauncherStore(s => s.status?.prefs.global.path ?? null)
  const { loadGrant, setGrant } = useLauncherStore.getState()
  const launching = useLauncherStore(s => s.launching !== null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is read again for
  useEffect(() => {
    void loadGrant()
  }, [loadGrant, cn, global, launching])
  const on = grant?.available === true && grant.on
  const hasGame = cn !== null || global !== null
  const lines = launchGrantLines(grant, error, hasGame)
  return (
    <Row title={t.grant} hint={t.grantHint} detail={lines.detail} error={lines.error}>
      <Switch
        checked={on}
        label={t.grant}
        disabled={busy || !grant?.available || (!on && !hasGame)}
        onChange={next => void setGrant(next)}
      />
    </Row>
  )
}

export function LauncherSettings() {
  const status = useLauncherStore(s => s.status)
  const loadError = useLauncherStore(s => s.loadError)
  const busy = useLauncherStore(s => s.editing || s.launching !== null)
  const { configure, refresh, resetCorrupt, toggleStarward } = useLauncherStore.getState()
  const [confirmReset, setConfirmReset] = useState(false)
  useEffect(() => {
    void refresh()
  }, [refresh])
  return (
    <Section title={t.title} link="launcher">
      {loadError ? (
        <div className="flex items-center gap-3 py-3 text-[13px] text-(--err)">
          <span className="mr-auto">{loadError === "corrupt" ? t.corrupt : t.storage}</span>
          {loadError === "corrupt" && (
            <>
              <Button variant="tertiary" isDisabled={busy} onPress={() => setConfirmReset(true)}>
                {t.reset}
              </Button>
              <ConfirmDelete
                open={confirmReset}
                title={t.resetTitle}
                busy={busy}
                onAnswer={confirmed => {
                  setConfirmReset(false)
                  if (confirmed) void resetCorrupt()
                }}
              >
                {t.resetHint}
              </ConfirmDelete>
            </>
          )}
          <Button variant="outline" isDisabled={busy} onPress={() => void refresh()}>
            {t.retry}
          </Button>
        </div>
      ) : (
        status &&
        CLIENTS.map(client => {
          const { path, silent } = status.prefs[client]
          const file = GAME_FILES[client]
          const pick = path ? t.change : t.pick
          return (
            <div
              key={client}
              className="flex flex-col gap-2.5 border-(--separator) border-t py-3.5"
            >
              <div className="flex items-center justify-between gap-5">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium text-sm">{t[client]}</span>
                  {path ? (
                    <span className="select-text break-all font-mono text-[12px]">{path}</span>
                  ) : (
                    <span className="text-[12px] text-muted">{t.unset(file)}</span>
                  )}
                </div>
                <div className="flex flex-none gap-2">
                  {path && (
                    <Button
                      variant="ghost"
                      className={ROW_BUTTON}
                      aria-label={`${t.clear} · ${t[client]}`}
                      isDisabled={busy}
                      onPress={() => void configure(client, { kind: "clear" })}
                    >
                      {t.clear}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className={ROW_BUTTON}
                    aria-label={`${pick} · ${t[client]}`}
                    isDisabled={busy}
                    onPress={() => void configure(client, { kind: "pick" })}
                  >
                    <FolderOpen aria-hidden className="size-4" />
                    {pick}
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 text-[12px] text-muted">
                {t.askOn}
                <Switch
                  checked={!silent}
                  label={`${t.askOn} · ${t[client]}`}
                  disabled={busy}
                  onChange={on => void configure(client, { kind: "setSilent", silent: !on })}
                />
              </div>
            </div>
          )
        })
      )}
      {status && !loadError && (
        <Row
          title={t.starward}
          hint={status.starwardAvailable ? t.starwardHint : t.starwardUnavailable}
        >
          <Switch
            checked={status.starwardEnabled}
            label={t.starward}
            disabled={busy || !status.starwardAvailable}
            onChange={enabled => void toggleStarward(enabled)}
          />
        </Row>
      )}
      {status && !loadError && <LaunchGrantRow />}
    </Section>
  )
}
