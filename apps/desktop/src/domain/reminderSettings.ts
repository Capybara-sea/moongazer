// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * When the overview's reminders come, one set per account: each is on or
 * off, with the amount that brings it or how long before its period ends.
 */

import { record } from "@/domain/json"

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** Come when an amount is reached. */
const AMOUNT_REMINDERS = ["resin", "realm"] as const
/** Come a while before a period, an event or the Welkin Moon ends, unless done by then. */
const LEAD_REMINDERS = [
  "commissions",
  "bosses",
  "welkin",
  "abyss",
  "theater",
  "stygian",
  "battlePass",
  "reputation",
  "shop",
  "events",
  "custom",
] as const
/** Come when something is ready. */
const PLAIN_REMINDERS = ["transformer"] as const

type AmountReminder = (typeof AMOUNT_REMINDERS)[number]
type LeadReminder = (typeof LEAD_REMINDERS)[number]
type PlainReminder = (typeof PLAIN_REMINDERS)[number]
export type ReminderKey = AmountReminder | LeadReminder | PlainReminder | "expeditions"

/** Each overview card's reminders, in the card's order; Adventure Rank Rewards never end. */
export const CARD_REMINDERS = {
  daily: ["resin", "commissions", "realm", "bosses", "expeditions", "transformer", "welkin"],
  challenges: ["abyss", "theater", "stygian"],
  todo: ["battlePass", "reputation", "shop", "events", "custom"],
} as const satisfies Record<string, readonly ReminderKey[]>
export type ReminderCard = keyof typeof CARD_REMINDERS

export const LEAD_UNITS = ["hours", "days"] as const
type LeadUnit = (typeof LEAD_UNITS)[number]
type Lead = { n: number; unit: LeadUnit }
export const MAX_LEAD = 99

/** The most each amount can be: Original Resin's cap, and Realm Currency's at Trust Rank 10. */
export const AMOUNT_MAX: Record<AmountReminder, number> = { resin: 200, realm: 2400 }

type AmountSetting = { on: boolean; amount: number }
export type LeadSetting = { on: boolean; lead: Lead }
type PlainSetting = { on: boolean }
/** `each`: as each expedition is done, else once all are. */
type ExpeditionSetting = { on: boolean; each: boolean }

export type ReminderSettings = Record<AmountReminder, AmountSetting> &
  Record<LeadReminder, LeadSetting> &
  Record<PlainReminder, PlainSetting> & { expeditions: ExpeditionSetting }

const hours = (n: number): Lead => ({ n, unit: "hours" })
const days = (n: number): Lead => ({ n, unit: "days" })

/** What an account has before its first save. */
export const DEFAULT_REMINDERS: ReminderSettings = {
  resin: { on: true, amount: 160 },
  realm: { on: false, amount: 1600 },
  commissions: { on: true, lead: hours(4) },
  bosses: { on: true, lead: days(1) },
  expeditions: { on: false, each: false },
  transformer: { on: true },
  welkin: { on: true, lead: days(3) },
  abyss: { on: true, lead: days(2) },
  theater: { on: true, lead: days(2) },
  stygian: { on: true, lead: days(2) },
  battlePass: { on: false, lead: days(1) },
  reputation: { on: false, lead: days(1) },
  shop: { on: false, lead: days(3) },
  events: { on: false, lead: days(1) },
  custom: { on: false, lead: hours(4) },
}

export const isAmountReminder = (key: ReminderKey): key is AmountReminder =>
  AMOUNT_REMINDERS.some(k => k === key)
export const isLeadReminder = (key: ReminderKey): key is LeadReminder =>
  LEAD_REMINDERS.some(k => k === key)

/** The settings with one reminder's replaced. */
export function withReminder<K extends ReminderKey>(
  settings: ReminderSettings,
  key: K,
  setting: ReminderSettings[K],
): ReminderSettings {
  return { ...settings, [key]: setting }
}

export function leadMs({ n, unit }: Lead) {
  return n * (unit === "days" ? DAY : HOUR)
}

const isAmount = (value: unknown, key: AmountReminder): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= AMOUNT_MAX[key]

const isLeadCount = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_LEAD

function parseLead(value: unknown, fallback: Lead): Lead {
  const raw = record(value)
  const unit = LEAD_UNITS.find(u => u === raw?.unit)
  const n = raw?.n
  return unit && isLeadCount(n) ? { n, unit } : fallback
}

/** The saved settings; what is missing or does not check out keeps its default. */
export function parseReminderSettings(text: string | null): ReminderSettings {
  let value: unknown
  try {
    value = text === null ? {} : JSON.parse(text)
  } catch {
    // Unreadable text counts as nothing saved.
    value = {}
  }
  const raw = record(value) ?? {}
  const out = { ...DEFAULT_REMINDERS }
  const on = (key: ReminderKey) => {
    const saved = record(raw[key])?.on
    return typeof saved === "boolean" ? saved : DEFAULT_REMINDERS[key].on
  }
  for (const key of AMOUNT_REMINDERS) {
    const amount = record(raw[key])?.amount
    out[key] = {
      on: on(key),
      amount: isAmount(amount, key) ? amount : DEFAULT_REMINDERS[key].amount,
    }
  }
  for (const key of LEAD_REMINDERS) {
    out[key] = { on: on(key), lead: parseLead(record(raw[key])?.lead, DEFAULT_REMINDERS[key].lead) }
  }
  for (const key of PLAIN_REMINDERS) out[key] = { on: on(key) }
  out.expeditions = { on: on("expeditions"), each: record(raw.expeditions)?.each === true }
  return out
}
