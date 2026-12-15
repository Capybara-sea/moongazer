// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, ButtonGroup, Dropdown } from "@heroui/react"
import { ChevronDown, Clock, LoaderCircle, Play } from "lucide-react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { launchButtonState } from "@/domain/gameClient"
import { text } from "@/i18n"
import { CLIENTS } from "@/lib/backend/launcher"
import { formatElapsed } from "@/lib/format"
import { useNow } from "@/lib/useNow"
import { shownGroup, useAccountStore } from "@/stores/accountStore"
import { useLauncherStore } from "@/stores/launcherStore"

const t = text.launcher

/** Only the clock ticks. Recompute from the Windows start time after sleep or a hidden window. */
function GameClock({ startedAt }: { startedAt: number }) {
  const now = useNow(1000)
  return (
    <span
      aria-live="off"
      className="tabular shrink-0 text-[13px] font-semibold leading-none text-foreground"
    >
      <span className="sr-only">{t.elapsed} </span>
      {formatElapsed(now - startedAt)}
    </span>
  )
}

/** A sibling of the account popover trigger, including in the compact sidebar. */
export function GameLaunchButton() {
  const uid = useAccountStore(s => shownGroup(s)?.uid ?? null)
  const { status, launching, editing, launch, loadError } = useLauncherStore()
  if (!status || loadError) return null
  const target = launchButtonState(status, uid, launching)
  if (!target) return null
  if (target === "running") {
    return (
      <Button
        isDisabled
        className="btn-own-bg mt-2 w-full flex-none gap-1.5 rounded-[10px] border border-[color-mix(in_srgb,var(--ok)_18%,transparent)] bg-[color-mix(in_srgb,var(--ok)_8%,transparent)] px-2.5 text-(--ok) text-[12px] leading-none disabled:opacity-100"
      >
        <Clock aria-hidden className="size-3.5 shrink-0" />
        {status.startedAt === null ? (
          t.gameRunning
        ) : (
          <>
            <span aria-hidden className="mr-auto">
              {t.runningLabel}
            </span>
            <GameClock startedAt={status.startedAt} />
          </>
        )}
      </Button>
    )
  }
  if (target === "starting") {
    return (
      <Button
        isDisabled
        variant="secondary"
        className="btn-own-bg mt-2 w-full flex-none gap-2 rounded-[10px] bg-(--accent-soft) text-[13px] text-(--info) leading-none disabled:opacity-100"
      >
        <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
        {t.starting}
      </Button>
    )
  }
  const both = !!(status.prefs.cn.path && status.prefs.global.path)
  const label = (
    <span className="inline-flex items-center gap-1.5 text-[13px] leading-none">
      <Play aria-hidden className="size-3.5 -translate-y-[0.5px] fill-current" />
      <span>{both && target !== "choose" ? t.playClient(t[target]) : t.play}</span>
    </span>
  )
  const menu = (
    <Dropdown>
      <Button
        isDisabled={editing}
        isIconOnly={target !== "choose"}
        aria-label={t.choose}
        className={
          target === "choose" ? "w-full gap-2 rounded-[10px]" : "w-8 min-w-8 [--btn-r:10px]"
        }
      >
        {target === "choose" && label}
        <ChevronDown aria-hidden className="mg-chev size-4 in-aria-expanded:rotate-180" />
      </Button>
      <Dropdown.Popover placement="top start" className="pop pop--menu min-w-[156px]">
        <MenuHighlight />
        <Dropdown.Menu
          aria-label={t.choose}
          onAction={key => {
            if (key === "cn" || key === "global") void launch(key)
          }}
        >
          {CLIENTS.map(client => (
            <Dropdown.Item key={client} id={client} textValue={t.playClient(t[client])}>
              {t.playClient(t[client])}
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
  return (
    <div className="mt-2 flex w-full flex-none">
      {target === "choose" ? (
        menu
      ) : both ? (
        <ButtonGroup variant="primary" className="w-full" isDisabled={editing}>
          <Button
            className="min-w-0 flex-1 px-1 [--btn-r:10px]"
            onPress={() => void launch(target)}
          >
            {label}
          </Button>
          {menu}
        </ButtonGroup>
      ) : (
        <Button
          isDisabled={editing}
          className="w-full rounded-[10px]"
          onPress={() => void launch(target)}
        >
          {label}
        </Button>
      )}
    </div>
  )
}
