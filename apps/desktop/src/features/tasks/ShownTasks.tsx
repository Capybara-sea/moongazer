// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { ListChecks, Pencil } from "lucide-react"
import { type ReactNode, useState } from "react"
import { Switch } from "@/components/Switch"
import { Tip } from "@/components/Tip"
import { ACTIVITY_GROUPS } from "@/domain/activities"
import { STANDING_TASKS } from "@/domain/standingTasks"
import type { CustomTask } from "@/domain/tasks"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import type { Prefs } from "@/stores/todoPrefsStore"
import { withHidden } from "./taskFilter"

const t = text.tasks

type Props = {
  prefs: Prefs
  onChange: (prefs: Prefs) => void
  custom: readonly CustomTask[]
  editable: boolean
  onEdit: (task: CustomTask) => void
}

/**
 * Which tasks the to-do card shows: a switch per standing task and per group of
 * events; the player's own tasks are always shown, and edited from here.
 */
export function ShownTasks({ prefs, onChange, custom, editable, onEdit }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Tip content={t.shown} className="flex">
        <Button
          variant="ghost"
          isIconOnly
          aria-label={t.shown}
          className="btn-s min-w-0 flex-none text-muted hover:text-foreground"
        >
          <ListChecks aria-hidden size={16} />
        </Button>
      </Tip>
      <Popover.Content
        placement="bottom end"
        offset={6}
        className="pop w-[440px] max-w-[calc(100vw-32px)] overflow-y-auto"
      >
        <Popover.Dialog aria-label={t.shown} className="pop-pad gap-0 p-4 text-[13px] outline-none">
          <h3 className="font-semibold">{t.shown}</h3>
          <p className="mt-0.5 mb-3 text-[12px] text-muted">{t.shownHint}</p>
          <Section className="mb-4" title={t.shownSections.standing}>
            {STANDING_TASKS.map(task => (
              <SwitchRow
                key={task}
                name={t.standing[task]}
                on={!prefs.hiddenTasks.has(task)}
                onChange={on =>
                  onChange({ ...prefs, hiddenTasks: withHidden(prefs.hiddenTasks, task, !on) })
                }
              />
            ))}
          </Section>
          <Section title={t.shownSections.events} className="mb-4 border-border border-t pt-3">
            {ACTIVITY_GROUPS.map(group => (
              <SwitchRow
                key={group}
                name={t.groups[group]}
                on={!prefs.hiddenGroups.has(group)}
                onChange={on =>
                  onChange({ ...prefs, hiddenGroups: withHidden(prefs.hiddenGroups, group, !on) })
                }
              />
            ))}
          </Section>
          <section className="flex flex-col gap-1.5 border-border border-t pt-3">
            <h4 className={HEADING}>{t.shownSections.custom}</h4>
            {custom.length === 0 ? (
              <p className="text-[12px] text-muted">{t.noCustom}</p>
            ) : (
              <ul className="flex flex-col">
                {custom.map(task => (
                  <li key={task.id} className="flex h-8 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">{task.name}</span>
                    <Button
                      variant="ghost"
                      isIconOnly
                      aria-label={t.edit(task.name)}
                      isDisabled={!editable}
                      onPress={() => {
                        setOpen(false)
                        onEdit(task)
                      }}
                      className="btn-s min-w-0 text-muted"
                    >
                      <Pencil aria-hidden size={14} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

const HEADING = "font-medium text-[12px] text-muted"

type SectionProps = { title: string; className?: string; children: ReactNode }

function Section({ title, className, children }: SectionProps) {
  return (
    <section className={cn("flex flex-col gap-1.5", className)}>
      <h4 className={HEADING}>{title}</h4>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1">{children}</div>
    </section>
  )
}

type SwitchRowProps = { name: string; on: boolean; onChange: (on: boolean) => void }

function SwitchRow({ name, on, onChange }: SwitchRowProps) {
  return (
    <div className="flex h-8 items-center justify-between gap-2">
      <span className="min-w-0 truncate">{name}</span>
      <Switch checked={on} label={t.shownLabel(name)} onChange={onChange} />
    </div>
  )
}
