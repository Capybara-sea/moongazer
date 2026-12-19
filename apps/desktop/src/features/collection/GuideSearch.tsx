// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Dropdown, toast } from "@heroui/react"
import { type RefObject, useRef, useState } from "react"
import { guideLogos } from "@/components/GuideLogos"
import { MenuHighlight } from "@/components/MenuHighlight"
import { Tip } from "@/components/Tip"
import { text } from "@/i18n"
import { GUIDE_SITES, type GuideSite, openGuideSearch, toBackendError } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { navigate } from "@/lib/route"
import { GUIDE_SETTINGS, useGuideStore } from "@/stores/guideStore"

const t = text.collection

type Props = {
  kind: "achievement" | "quest" | "anecdote"
  title: string
  /** A quest may need the act or parent quest in the query. */
  keyword?: string
  className?: string
}
type Query = Omit<Props, "className">

const SETTINGS = "settings"

export function guideQuery(site: GuideSite, { kind, title, keyword }: Query) {
  if (kind === "anecdote") return text.anecdotePage.guideKeyword(title, site === "bilibili")
  if (kind === "achievement" && (site === "miyoushe" || site === "hoyolab")) {
    return text.achievementPage.guideKeyword(title)
  }
  return t.searchKeyword(keyword ?? title)
}

function search(site: GuideSite, query: Query) {
  openGuideSearch(site, guideQuery(site, query)).catch((error: unknown) => {
    toast(t.searchFailed, {
      description: toBackendError(error).message,
      variant: "danger",
      timeout: 0,
    })
  })
}

/**
 * A button for each guide site turned on in Settings, none when all are off.
 * A right click on them opens a menu of every site and the way to Settings.
 */
export function GuideSearch({ className, ...query }: Props) {
  const sites = useGuideStore(s => s.sites)
  const [menu, setMenu] = useState(false)
  // Lists draw hundreds of these, so the menu mounts on the first right click.
  const [used, setUsed] = useState(false)
  const anchor = useRef<HTMLElement>(null)
  if (sites.length === 0) return null
  const open = (button: HTMLElement) => {
    anchor.current = button
    setUsed(true)
    setMenu(true)
  }
  return (
    <span className={cn("relative inline-flex flex-none items-center gap-0.5", className)}>
      {sites.map(site => (
        <GuideButton key={site} site={site} onMenu={open} {...query} />
      ))}
      {used && <GuideMenu anchor={anchor} open={menu} onOpenChange={setMenu} query={query} />}
    </span>
  )
}

type MenuProps = {
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onOpenChange: (open: boolean) => void
  query: Query
}

/**
 * Every site, then the way to Settings. Not inside a Dropdown, which is where
 * HeroUI adds its dropdown classes, so they are given here.
 */
function GuideMenu({ anchor, open, onOpenChange: setMenu, query }: MenuProps) {
  return (
    <Dropdown.Popover
      triggerRef={anchor}
      isOpen={open}
      onOpenChange={setMenu}
      placement="bottom start"
      offset={6}
      className="dropdown__popover pop pop--menu min-w-36"
    >
      <MenuHighlight />
      <Dropdown.Menu
        aria-label={t.searchGuides(query.title)}
        autoFocus="first"
        className="dropdown__menu text-[13px]"
        onAction={key => {
          setMenu(false)
          const site = GUIDE_SITES.find(s => s === key)
          if (site) search(site, query)
          else if (key === SETTINGS) navigate("settings", GUIDE_SETTINGS)
        }}
      >
        <Dropdown.Section id="sites" aria-label={t.searchGuides(query.title)}>
          {GUIDE_SITES.map(site => (
            <Dropdown.Item key={site} id={site} textValue={text.settings.guideNames[site]}>
              <span className="flex items-center gap-2">
                <span className="flex text-muted">{guideLogos[site]}</span>
                {text.settings.guideNames[site]}
              </span>
            </Dropdown.Item>
          ))}
        </Dropdown.Section>
        <Dropdown.Section
          id="change"
          aria-label={t.guideSettings}
          className="mt-1 border-(--separator) border-t pt-1"
        >
          <Dropdown.Item id={SETTINGS} textValue={t.guideSettings} className="text-muted">
            {t.guideSettings}
          </Dropdown.Item>
        </Dropdown.Section>
      </Dropdown.Menu>
    </Dropdown.Popover>
  )
}

type ButtonProps = Query & { site: GuideSite; onMenu?: (button: HTMLElement) => void }

export function GuideButton({ site, onMenu, ...query }: ButtonProps) {
  const label = t.searchGuide[site](query.title)
  return (
    <Tip
      content={
        <>
          <span>{label}</span>
          <span className="text-muted">{t.guideMenuHint}</span>
        </>
      }
      className="contents"
    >
      <button
        type="button"
        aria-label={label}
        onClick={() => search(site, query)}
        onContextMenu={event => {
          event.preventDefault()
          onMenu?.(event.currentTarget)
        }}
        className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] text-muted transition-colors duration-150 hover:bg-default/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none"
      >
        {guideLogos[site]}
      </button>
    </Tip>
  )
}
