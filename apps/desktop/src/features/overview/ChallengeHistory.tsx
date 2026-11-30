// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { AlertDialog, Button } from "@heroui/react"
import { History } from "lucide-react"
import { useEffect, useState } from "react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Pager } from "@/components/Pager"
import { Segmented } from "@/components/Segmented"
import { lookup } from "@/domain/names"
import { itemOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { hutaoFieldLabel } from "@/i18n/hutaoFields"
import {
  CHALLENGE_KINDS,
  type ChallengeKind,
  getChallengeHistory,
  getHutaoUids,
} from "@/lib/backend/hutao"
import { isRecord } from "@/lib/backend/shared"
import { formatDate, formatDateTime, formatNumber, maskUid } from "@/lib/format"
import { useAppearanceStore } from "@/stores/appearanceStore"

const t = text.hutao
const PAGE_SIZE = 20
const MODES = CHALLENGE_KINDS.map(value => ({ value, label: t.kinds[value] }))
const DATES = new Set(["at", "start_at", "end_at"])

export function ChallengeHistory({ uid }: { uid: number | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onPress={() => setOpen(true)}>
        <History aria-hidden size={16} />
        {t.challengeHistory}
      </Button>
      <AlertDialog isOpen={open} onOpenChange={setOpen}>
        <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
          <AlertDialog.Container>
            <AlertDialog.Dialog className="w-[740px] max-w-full">
              <AlertDialog.Header>
                <AlertDialog.Heading>{t.challengeHistory}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto px-1 text-[13px]">
                {open && <HistoryContents key={uid ?? "none"} currentUid={uid} />}
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="secondary" slot="close">
                  {t.close}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  )
}

function HistoryContents({ currentUid }: { currentUid: number | null }) {
  const masked = useAppearanceStore(s => s.maskUid)
  const [accounts, setAccounts] = useState<number[] | null>(null)
  const [accountError, setAccountError] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [kind, setKind] = useState<ChallengeKind>("abyss")
  useEffect(() => {
    let active = true
    void getHutaoUids("challenges").then(
      uids => {
        if (active) setAccounts(uids)
      },
      () => {
        if (active) setAccountError(true)
      },
    )
    return () => {
      active = false
    }
  }, [])
  const uid = picked ?? currentUid ?? accounts?.[0] ?? null
  const candidates =
    currentUid === null ? (accounts ?? []) : [...new Set([currentUid, ...(accounts ?? [])])]
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label={t.challengeHistory} options={MODES} value={kind} onPick={setKind} />
        {uid !== null && candidates.length > 1 && (
          <LabeledSelect
            label="UID"
            value={String(uid)}
            options={candidates.map((value, index) => ({
              value: String(value),
              label: masked
                ? `${text.accounts.unnamed(index + 1)} · ${maskUid(value)}`
                : String(value),
            }))}
            onChange={value => setPicked(Number(value))}
          />
        )}
      </div>
      {uid !== null && <SeasonList key={`${uid}:${kind}`} uid={uid} kind={kind} />}
      {uid === null && !accountError && (
        <p role="status">{accounts === null ? t.loading : t.noChallenges}</p>
      )}
      {accountError && (
        <p role="alert" className="text-(--err)">
          {t.failed}
        </p>
      )}
    </>
  )
}

type Season = Awaited<ReturnType<typeof getChallengeHistory>>[number]

function SeasonList({ uid, kind }: { uid: number; kind: ChallengeKind }) {
  const [seasons, setSeasons] = useState<Season[] | null>(null)
  const [error, setError] = useState(false)
  const [page, setPage] = useState(0)
  useEffect(() => {
    let active = true
    void getChallengeHistory(uid, kind).then(
      entries => {
        if (active) setSeasons(entries)
      },
      () => {
        if (active) setError(true)
      },
    )
    return () => {
      active = false
    }
  }, [uid, kind])
  if (error)
    return (
      <p role="alert" className="text-(--err)">
        {t.failed}
      </p>
    )
  if (!seasons) return <p role="status">{t.loading}</p>
  if (seasons.length === 0) return <p>{t.noChallenges}</p>
  return (
    <>
      <ol className="flex flex-col gap-1.5">
        {seasons.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(entry => (
          <li key={entry.season}>
            <SeasonCard entry={entry} kind={kind} />
          </li>
        ))}
      </ol>
      <Pager page={page} pages={Math.ceil(seasons.length / PAGE_SIZE)} onPage={setPage} />
    </>
  )
}

function SeasonCard({ entry, kind }: { entry: Season; kind: ChallengeKind }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <details
      className="rounded-[9px] border border-border px-3 py-2"
      onToggle={event => setExpanded(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-medium">{title(entry, kind)}</summary>
      {expanded && <Fields value={entry} />}
    </details>
  )
}

function title(entry: Season, kind: ChallengeKind) {
  const start = typeof entry.start_at === "number" ? formatDate(entry.start_at) : null
  const end = typeof entry.end_at === "number" ? formatDate(entry.end_at) : null
  const date = start && end && start !== end ? `${start} – ${end}` : (start ?? end)
  const stars =
    kind === "abyss" ? entry.total_star : isRecord(entry.stat) ? entry.stat.medal_num : null
  const mode = isRecord(entry.single) && isRecord(entry.single.best) ? entry.single : entry.mp
  const best = isRecord(mode) && isRecord(mode.best) ? mode.best : undefined
  const score =
    typeof stars === "number"
      ? `${stars} ★`
      : typeof best?.difficulty === "number"
        ? text.challenges.stygianDifficulty(best.difficulty)
        : null
  return [t.season(entry.season), date, score].filter(Boolean).join(" · ")
}

function Fields({ value }: { value: Record<string, unknown> }) {
  return (
    <dl className="my-1.5 flex flex-col gap-1 border-border border-l pl-3 text-xs">
      {Object.entries(value).flatMap(([field, item]) => {
        if (item === null || item === undefined) return []
        const label = hutaoFieldLabel(field)
        if (Array.isArray(item)) {
          return [
            <div key={field}>
              <dt className="font-medium">{label}</dt>
              <dd>
                {item.every(entry => !isRecord(entry)) ? (
                  item.join(" · ")
                ) : (
                  <ol className="list-inside list-decimal space-y-1">
                    {item.filter(isRecord).map((entry, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: A season's nested entries are read-only.
                      <li key={index} className="text-muted">
                        <Fields value={entry} />
                      </li>
                    ))}
                  </ol>
                )}
              </dd>
            </div>,
          ]
        }
        if (isRecord(item)) {
          return [
            <div key={field}>
              <dt className="font-medium">{label}</dt>
              <dd>
                <Fields value={item} />
              </dd>
            </div>,
          ]
        }
        return [
          <div key={field} className="flex flex-wrap gap-x-2">
            <dt className="text-muted">{label}</dt>
            <dd className="select-text break-all">{fieldValue(field, item)}</dd>
          </div>,
        ]
      })}
    </dl>
  )
}

function fieldValue(field: string, item: unknown) {
  if (typeof item === "boolean") return item ? t.yes : t.no
  if (typeof item !== "number") return String(item)
  if (DATES.has(field)) return formatDateTime(item)
  if (field === "id" || field === "avatar_id") {
    const avatar = itemOf(item)
    return avatar?.kind === "characters" ? lookup("characters", avatar.key).name : String(item)
  }
  return formatNumber(item)
}
