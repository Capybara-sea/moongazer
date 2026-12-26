// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Fragment, useEffect, useState } from "react"
import type { Account } from "@/domain/account"
import { type AccountGroup, latestKept } from "@/domain/accounts"
import { serverZone } from "@/domain/gameTime"
import { regionOf } from "@/domain/notices"
import { CARD_REMINDERS } from "@/domain/reminderSettings"
import { parseTasksDoc, type TasksDoc } from "@/domain/tasks"
import { getTasksData } from "@/lib/backend"
import { useAccountStore } from "@/stores/accountStore"
import { useMessageStore } from "@/stores/messageStore"
import { useNoticeStore } from "@/stores/noticeStore"
import { useRemindersStore } from "@/stores/remindersStore"
import { useTasksStore } from "@/stores/tasksStore"
import { useTodoPrefs } from "@/stores/todoPrefsStore"
import { useWishStore } from "@/stores/wishStore"
import { dueReminders, nextCheck, reminders, wishReminders } from "./reminders"

type Source = { account: Account; takenAt: number; realmSince: number }

const realmOf = (account: Account) => {
  const realm = account.tasks?.realm
  return realm && `${realm.value}/${realm.limit}/${realm.comfort}`
}

/**
 * Records each account's reminders as they come due while the app runs.
 * Their settings are kept by UID, so an account without one has none. Renders nothing.
 */
export function ReminderTimer() {
  const accounts = useAccountStore(s => s.accounts)
  return accounts.map(group =>
    group.uid === null ? null : (
      <Fragment key={group.token}>
        <AccountReminders group={group} uid={group.uid} />
        <WishReminders token={group.token} uid={group.uid} />
      </Fragment>
    ),
  )
}

/** Those of the account's wishes that wait for their official records; they have no setting. */
function WishReminders({ token, uid }: { token: number; uid: number }) {
  const waiting = useWishStore(s => s.waiting[uid])
  const zone = serverZone(uid)
  useEffect(() => {
    if (!waiting) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const list = wishReminders(waiting, token)
    const deliver = () => {
      const now = Date.now()
      for (const message of dueReminders(list, now)) useMessageStore.getState().add(message)
      timer = setTimeout(deliver, nextCheck(list, now, zone) - now)
    }
    deliver()
    return () => clearTimeout(timer)
  }, [waiting, token, zone])
  return null
}

/**
 * The reminders worked out from the account's newest snapshot whose export
 * is kept; the account store reads it.
 */
function AccountReminders({ group, uid }: { group: AccountGroup; uid: number }) {
  const latest = latestKept(group)
  const entry = useAccountStore(s => (latest ? s.entries[latest.id] : undefined))
  // While playing a new head row comes every 15 s: the reminders keep the
  // last account read while the next is read.
  const [source, setSource] = useState<Source | null>(null)
  if (!latest && source) setSource(null)
  if (latest && entry?.status === "ready" && entry.account !== source?.account) {
    const same = source !== null && realmOf(source.account) === realmOf(entry.account)
    setSource({
      account: entry.account,
      takenAt: latest.takenAt,
      realmSince: same ? source.realmSince : latest.takenAt,
    })
  }

  const saved = useRemindersStore(s => s.byUid[uid])
  useEffect(() => {
    void useRemindersStore.getState().load(uid)
  }, [uid])
  const settings = saved?.status === "ready" ? saved.settings : null
  const tasks = useTasksDoc(
    uid,
    settings !== null && CARD_REMINDERS.todo.some(key => settings[key].on),
  )
  const [prefs] = useTodoPrefs()
  // As read for the home page or the overview; not read for this alone.
  const notices = useNoticeStore(s => (s.region === regionOf(uid) ? s.notices : undefined))

  const { token } = group
  const zone = serverZone(uid)
  useEffect(() => {
    if (!source || !settings) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const deliver = () => {
      const now = Date.now()
      const list = reminders({
        ...source,
        token,
        settings,
        tasks,
        notices,
        hiddenGroups: prefs.hiddenGroups,
        now,
      })
      for (const message of dueReminders(list, now)) useMessageStore.getState().add(message)
      timer = setTimeout(deliver, nextCheck(list, now, zone) - now)
    }
    deliver()
    return () => clearTimeout(timer)
  }, [source, settings, tasks, notices, prefs.hiddenGroups, token, zone])

  return null
}

/**
 * The account's to-do ticks and own tasks, when `needed`: the to-do card's
 * while it shows the account, so ticks count at once, and kept when it shows
 * another, as only the card changes them; read as saved before it shows it.
 */
function useTasksDoc(uid: number, needed: boolean): TasksDoc | null {
  const shown = useTasksStore(s => (s.uid === uid && s.status === "ready" ? s.doc : null))
  const [read, setRead] = useState<{ uid: number; doc: TasksDoc } | null>(null)
  if (shown && read?.doc !== shown) setRead({ uid, doc: shown })
  const have = read?.uid === uid
  useEffect(() => {
    if (!needed || have) return
    let gone = false
    getTasksData(uid).then(
      text => {
        if (!gone) setRead({ uid, doc: parseTasksDoc(text) })
      },
      () => {
        // The to-do's reminders wait till the card reads them.
      },
    )
    return () => {
      gone = true
    }
  }, [uid, needed, have])
  return shown ?? (read?.uid === uid ? read.doc : null)
}
