// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, ButtonGroup, Dropdown } from "@heroui/react"
import { ChevronDown, Clock, LoaderCircle, Play } from "lucide-react"
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { launchButtonState } from "@/domain/gameClient"
import { text } from "@/i18n"
import { CLIENTS } from "@/lib/backend/launcher"
import { formatElapsed } from "@/lib/format"
import { motionAllowed } from "@/lib/motion"
import { useHeightGlide } from "@/lib/useHeightGlide"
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

/** In the order they stay mounted in: an element moved in the page would replay its way in. */
const KINDS = ["launch", "starting", "running"] as const
type Face = { kind: (typeof KINDS)[number] | null; node: ReactNode }
/** As long as the way out in controls.css. */
const LEAVE_MS = 400

/**
 * The button's looks in one place: one fades in over the one before, which
 * stays on until it has faded out. Back to it on the way, it turns back from
 * where it is. The height slides when the button appears or goes.
 */
function Faces({ kind, node }: Face) {
  const frame = useRef<HTMLDivElement>(null)
  const last = useRef(node)
  const [shown, setShown] = useState(kind)
  const [leaving, setLeaving] = useState<Face | null>(null)
  if (kind !== shown) {
    setShown(kind)
    setLeaving(motionAllowed() ? { kind: shown, node: last.current } : null)
  }
  useLayoutEffect(() => {
    last.current = node
  }, [node])
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(null), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving])
  useHeightGlide(frame, kind === null)
  return (
    <div ref={frame} className="relative w-full flex-none">
      {KINDS.map(k => {
        if (k === kind) {
          return (
            <div key={k} className="mg-face pt-2">
              {node}
            </div>
          )
        }
        return leaving?.kind === k ? (
          <div key={k} inert className="mg-face is-leaving absolute inset-x-0 top-0 pt-2">
            {leaving.node}
          </div>
        ) : null
      })}
    </div>
  )
}

/** A sibling of the account popover trigger, including in the compact sidebar. */
export function GameLaunchButton() {
  const uid = useAccountStore(s => shownGroup(s)?.uid ?? null)
  const status = useLauncherStore(s => s.status)
  const launching = useLauncherStore(s => s.launching)
  const editing = useLauncherStore(s => s.editing)
  const loadError = useLauncherStore(s => s.loadError)
  const { launch } = useLauncherStore.getState()
  const target = status && !loadError && launchButtonState(status, uid, launching)
  if (!target) return <Faces kind={null} node={null} />
  if (target === "running") {
    const face = (
      <Button
        isDisabled
        className="btn-own-bg w-full border border-[color-mix(in_srgb,var(--ok)_18%,transparent)] bg-[color-mix(in_srgb,var(--ok)_8%,transparent)] px-2.5 text-(--ok) text-[12px] leading-none disabled:opacity-100"
      >
        <span className="mg-face__in flex w-full items-center justify-center gap-1.5">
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
        </span>
      </Button>
    )
    return <Faces kind="running" node={face} />
  }
  if (target === "starting") {
    const face = (
      <Button
        isDisabled
        variant="secondary"
        className="btn-own-bg w-full bg-(--accent-soft) text-[13px] text-(--info) leading-none disabled:opacity-100"
      >
        <span className="mg-face__in inline-flex items-center gap-2">
          <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
          {t.starting}
        </span>
      </Button>
    )
    return <Faces kind="starting" node={face} />
  }
  const both = !!(status.prefs.cn.path && status.prefs.global.path)
  const label = (
    <span className="mg-face__in inline-flex items-center gap-1.5 text-[13px] leading-none">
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
        className={target === "choose" ? "w-full gap-2" : "w-8 min-w-8"}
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
  const face = (
    <div className="flex">
      {target === "choose" ? (
        menu
      ) : both ? (
        <ButtonGroup variant="primary" className="w-full" isDisabled={editing}>
          <Button className="min-w-0 flex-1 px-1" onPress={() => void launch(target)}>
            {label}
          </Button>
          {menu}
        </ButtonGroup>
      ) : (
        <Button isDisabled={editing} className="w-full" onPress={() => void launch(target)}>
          {label}
        </Button>
      )}
    </div>
  )
  return <Faces kind="launch" node={face} />
}
