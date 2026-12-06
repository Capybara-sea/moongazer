// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { Bell, BellOff } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { Segmented } from "@/components/Segmented"
import { Switch } from "@/components/Switch"
import { Tip } from "@/components/Tip"
import {
  AMOUNT_MAX,
  CARD_REMINDERS,
  DEFAULT_REMINDERS,
  isAmountReminder,
  isLeadReminder,
  LEAD_UNITS,
  MAX_LEAD,
  type ReminderCard,
  type ReminderKey,
  type ReminderSettings,
  withReminder,
} from "@/domain/reminderSettings"
import { text } from "@/i18n"
import { useRemindersStore } from "@/stores/remindersStore"

const t = text.reminders

const FIELD =
  "flex h-8 items-center rounded-[8px] border border-(--field-border) bg-(--field-background) px-2 has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-(--focus) has-[:focus-visible]:outline-offset-2"

function nameOf(key: ReminderKey) {
  switch (key) {
    case "abyss":
    case "theater":
    case "stygian":
      return text.challenges[key]
    case "battlePass":
    case "reputation":
    case "shop":
      return text.tasks.standing[key]
    case "events":
      return t.events
    case "custom":
      return t.custom
    default:
      return text.daily[key]
  }
}

/** Settings changed in the open popover, for the account they were changed for. */
type Draft = { uid: number; settings: ReminderSettings }
type Edit = (edit: (settings: ReminderSettings) => ReminderSettings) => void

function save(draft: Draft | null) {
  const saved = draft && useRemindersStore.getState().byUid[draft.uid]
  if (draft && saved && saved.settings !== draft.settings) {
    useRemindersStore.getState().change(draft.uid, () => draft.settings)
  }
}

/**
 * The bell on an overview card's header: when each of the card's reminders
 * comes, for the account shown. Changes are saved as the popover closes, so
 * reminders never run on a number half typed or a lead whose unit is yet to
 * be switched. Without a UID nothing can be kept, so it is off.
 */
export function ReminderBell({ card, uid }: { card: ReminderCard; uid: number | null }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const entry = useRemindersStore(s => (uid === null ? undefined : s.byUid[uid]))
  useEffect(() => {
    if (uid !== null) void useRemindersStore.getState().load(uid)
  }, [uid])
  // Another account shown while open, or the card going away: keep what was changed.
  useEffect(() => {
    if (draft && draft.uid !== uid) {
      save(draft)
      setDraft(null)
      setOpen(false)
    }
  }, [draft, uid])
  const pending = useRef(draft)
  pending.current = draft
  useEffect(() => () => save(pending.current), [])
  // The popover stays open when the window goes to the tray, and quitting runs no cleanup.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== "hidden") return
      save(pending.current)
      setDraft(null)
      setOpen(false)
    }
    document.addEventListener("visibilitychange", hidden)
    return () => document.removeEventListener("visibilitychange", hidden)
  }, [])

  const keys = CARD_REMINDERS[card]
  const settings = (draft?.uid === uid ? draft?.settings : undefined) ?? entry?.settings
  const shown = settings ?? DEFAULT_REMINDERS
  const title = t.titles[card]
  const Icon = uid !== null && keys.some(key => shown[key].on) ? Bell : BellOff
  const editable = uid !== null && entry?.status === "ready"
  const edit: Edit = change => {
    if (uid === null || !entry || entry.status !== "ready") return
    setDraft(before => ({
      uid,
      settings: change(before?.uid === uid ? before.settings : entry.settings),
    }))
  }
  const problem =
    entry?.status === "loading"
      ? t.loading
      : entry?.status === "failed"
        ? t.loadFailed(entry.error ?? "")
        : entry?.saveError
          ? t.saveFailed(entry.saveError)
          : undefined
  return (
    <Popover
      isOpen={open}
      onOpenChange={next => {
        if (!next) {
          save(draft)
          setDraft(null)
        }
        setOpen(next)
      }}
    >
      <Tip content={uid === null ? t.noUid : title} className="flex">
        <Button
          variant="ghost"
          isIconOnly
          aria-label={title}
          isDisabled={uid === null}
          className="btn-s min-w-0 flex-none text-muted hover:text-foreground"
        >
          <Icon aria-hidden size={16} />
        </Button>
      </Tip>
      <Popover.Content
        placement="bottom end"
        offset={6}
        className="glass w-[480px] max-w-[calc(100vw-32px)] overflow-y-auto rounded-[12px] border border-border bg-(--overlay-glass,var(--overlay)) p-0 shadow-(--pop-shadow)"
      >
        <Popover.Dialog aria-label={title} className="flex flex-col p-4 text-[13px] outline-none">
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-0.5 mb-1.5 text-[12px] text-muted">{t.hint}</p>
          {problem && <p className="pb-1.5 text-[12px] text-muted">{problem}</p>}
          <ul className="flex flex-col">
            {keys.map(key => (
              <Item key={key} id={key} settings={shown} editable={editable} onChange={edit} />
            ))}
          </ul>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

type ItemProps = {
  id: ReminderKey
  settings: ReminderSettings
  editable: boolean
  onChange: Edit
}

/** One reminder: its switch and name, and the amount or lead that brings it. */
function Item({ id, settings, editable, onChange }: ItemProps) {
  const name = nameOf(id)
  const on = settings[id].on
  const condition = t.conditions[id]
  const off = !editable || !on
  let control: ReactNode
  if (isAmountReminder(id)) {
    control = (
      <>
        <span className="text-muted">{t.reach}</span>
        <NumberField
          value={settings[id].amount}
          max={AMOUNT_MAX[id]}
          label={t.amountLabel(name)}
          disabled={off}
          onCommit={amount => onChange(s => withReminder(s, id, { ...s[id], amount }))}
        />
        {t.reachAfter && <span className="text-muted">{t.reachAfter}</span>}
      </>
    )
  } else if (isLeadReminder(id)) {
    const { lead } = settings[id]
    control = (
      <>
        {t.before[id] && <span className="text-muted">{t.before[id]}</span>}
        <NumberField
          value={lead.n}
          max={MAX_LEAD}
          label={t.leadLabel(name)}
          disabled={off}
          onCommit={n =>
            onChange(s => withReminder(s, id, { ...s[id], lead: { ...s[id].lead, n } }))
          }
        />
        <Segmented
          label={t.unitLabel(name)}
          value={lead.unit}
          options={LEAD_UNITS.map(unit => ({ value: unit, label: t.units[unit] }))}
          disabled={off}
          onPick={unit =>
            onChange(s => withReminder(s, id, { ...s[id], lead: { ...s[id].lead, unit } }))
          }
          className="[&_button]:h-7 [&_button]:px-2"
        />
        {t.after[id] && <span className="text-muted">{t.after[id]}</span>}
      </>
    )
  } else if (id === "expeditions") {
    control = (
      <Segmented
        label={t.expeditionModesLabel}
        value={settings.expeditions.each ? "each" : "all"}
        options={(["all", "each"] as const).map(mode => ({
          value: mode,
          label: t.expeditionModes[mode],
        }))}
        disabled={off}
        onPick={mode =>
          onChange(s => withReminder(s, id, { ...s.expeditions, each: mode === "each" }))
        }
        className="[&_button]:h-7 [&_button]:px-2"
      />
    )
  } else {
    control = <span className="text-muted">{t.ready[id]}</span>
  }
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-(--separator) border-t py-2.5 first:border-t-0">
      <Switch
        checked={on}
        label={name}
        disabled={!editable}
        onChange={next => onChange(s => withReminder(s, id, { ...s[id], on: next }))}
      />
      <div className="min-w-32 flex-1">
        <div className="font-medium">{name}</div>
        {condition && <div className="text-[11.5px] text-muted leading-snug">{condition}</div>}
      </div>
      <div className="ml-auto flex flex-none items-center gap-1.5">{control}</div>
    </li>
  )
}

type FieldProps = {
  value: number
  max: number
  label: string
  disabled: boolean
  onCommit: (n: number) => void
}

/**
 * A whole number from 1, more than `max` taken as `max`. What is typed counts as it goes;
 * on leaving, the field shows what counted.
 */
function NumberField({ value, max, label, disabled, onCommit }: FieldProps) {
  const [typed, setTyped] = useState(String(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    setTyped(String(value))
  }
  return (
    <label className={FIELD}>
      <span className="sr-only">{label}</span>
      <input
        type="number"
        min={1}
        max={max}
        value={typed}
        disabled={disabled}
        onChange={e => {
          const next = e.currentTarget.value
          const n = Number(next)
          setTyped(next)
          if (next !== "" && Number.isInteger(n) && n >= 1) onCommit(Math.min(n, max))
        }}
        onBlur={() => setTyped(String(value))}
        className="tabular w-12 min-w-0 bg-transparent text-right text-foreground outline-none"
      />
    </label>
  )
}
