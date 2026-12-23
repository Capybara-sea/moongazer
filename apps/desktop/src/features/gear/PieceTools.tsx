// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Dropdown } from "@heroui/react"
import { Bookmark, Filter, Trash2 } from "lucide-react"
import { type MouseEvent, type ReactNode, type RefObject, useRef, useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { Tip } from "@/components/Tip"
import { type Mark, toggleMark } from "@/domain/gearMarks"
import type { Artifact } from "@/domain/good"
import { lockable } from "@/domain/ingame"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"

const t = text.gear.marks
/** The marks with their buttons. */
export const MARKS = [
  { mark: "keep", icon: Bookmark, label: t.keep, set: t.keepTip, unset: t.unkeep, says: t.kept },
  { mark: "drop", icon: Trash2, label: t.drop, set: t.dropTip, unset: t.undrop, says: t.dropped },
] as const

type MarkProps = {
  artifact: Artifact
  /** The account's. */
  artifacts: readonly Artifact[]
  mark: Mark | undefined
}

/** Marks a piece of these, the account's, or takes the same mark off. */
export const pressMark = (artifacts: readonly Artifact[], artifact: Artifact, mark: Mark) =>
  useGearStore
    .getState()
    .change(data => ({ ...data, marks: toggleMark(data.marks, artifacts, artifact, mark) }))

/** What the player marked an artifact as. */
export function MarkIcon({ mark }: { mark: Mark }) {
  const found = MARKS.find(each => each.mark === mark)
  if (!found) return null
  const Icon = found.icon
  return (
    <Tip
      content={found.says}
      className={cn("flex items-center", mark === "keep" ? "text-(--ok)" : "text-(--warn)")}
    >
      <Icon role="img" aria-label={found.says} size={14} />
    </Tip>
  )
}

type Props = MarkProps & { className?: string; children: ReactNode }

/**
 * An artifact's row or card with what can be done to it: buttons to mark it over its top edge under
 * the pointer or the focus, and the same with a right-click.
 */
export function PieceTools({ className, children, ...props }: Props) {
  const { artifact, artifacts, mark } = props
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const openMenu = (event: MouseEvent) => {
    const around = box.current?.getBoundingClientRect()
    if (!around) return
    event.preventDefault()
    setAt({ left: event.clientX - around.left, top: event.clientY - around.top })
    setOpen(true)
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the buttons and the panel beside do the same
    <div ref={box} onContextMenu={openMenu} className={cn("group/piece relative", className)}>
      {children}
      {lockable(artifact) && (
        <div
          role="toolbar"
          aria-label={t.tools}
          className="-top-3.5 absolute right-2 z-10 flex gap-0.5 rounded-[8px] border border-border bg-overlay pointer-events-none p-0.5 opacity-0 shadow-(--pop-shadow) transition-opacity duration-150 focus-within:opacity-100 group-hover/piece:pointer-events-auto group-hover/piece:opacity-100 group-has-[:focus-visible]/piece:opacity-100 motion-reduce:transition-none"
        >
          {MARKS.map(({ mark: each, icon: Icon, label, set, unset }) => (
            <Tip key={each} content={mark === each ? unset : set} className="flex">
              <button
                type="button"
                aria-label={label}
                aria-pressed={mark === each}
                // The marked piece may leave the list: a double-click's second is on the next one.
                onClick={({ detail }) => detail < 2 && pressMark(artifacts, artifact, each)}
                className={cn(
                  "flex h-6 w-7 cursor-pointer items-center justify-center rounded-[6px] transition-colors duration-150 hover:bg-default focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
                  mark === each ? "bg-(--accent-soft) text-(--accent-text)" : "text-muted",
                )}
              >
                <Icon aria-hidden size={14} />
              </button>
            </Tip>
          ))}
        </div>
      )}
      {at && (
        <>
          <span ref={anchor} aria-hidden className="absolute size-0" style={at} />
          <Menu {...props} anchor={anchor} open={open} onOpenChange={setOpen} />
        </>
      )}
    </div>
  )
}

type MenuProps = MarkProps & {
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** As the guides' menu: not inside a Dropdown, so its classes are given here. */
function Menu({ anchor, open, onOpenChange, ...props }: MenuProps) {
  const { artifact, artifacts, mark } = props
  const { similar } = text.gear.value
  return (
    <Dropdown.Popover
      triggerRef={anchor}
      isOpen={open}
      onOpenChange={onOpenChange}
      placement="bottom start"
      offset={2}
      className="dropdown__popover pop pop--menu min-w-36"
    >
      <MenuHighlight />
      <Dropdown.Menu
        aria-label={t.tools}
        autoFocus="first"
        className="dropdown__menu text-[13px]"
        onAction={key => {
          onOpenChange(false)
          const picked = MARKS.find(each => each.mark === key)
          if (picked) pressMark(artifacts, artifact, picked.mark)
          else useGearViewStore.getState().showSimilar(artifact)
        }}
      >
        {[
          ...(lockable(artifact)
            ? MARKS.map(({ mark: id, icon, set, unset }) => ({
                id,
                icon,
                label: mark === id ? unset : set,
              }))
            : []),
          { id: "similar", icon: Filter, label: similar },
        ].map(({ id, icon: Icon, label }) => (
          <Dropdown.Item key={id} id={id} textValue={label}>
            <span className="flex items-center gap-2">
              <Icon aria-hidden size={14} className="flex-none text-muted" />
              {label}
            </span>
          </Dropdown.Item>
        ))}
      </Dropdown.Menu>
    </Dropdown.Popover>
  )
}
