// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { AlertDialog, Button } from "@heroui/react"
import { ChevronRight, History } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { EmptyState } from "@/components/EmptyState"
import { Fold } from "@/components/Fold"
import { Pager } from "@/components/Pager"
import { Segmented } from "@/components/Segmented"
import { TabFrame } from "@/components/TabFrame"
import { serverDay, serverZone, type Zone } from "@/domain/gameTime"
import { lookup } from "@/domain/names"
import { itemOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { CHALLENGE_KINDS, type ChallengeKind, getChallengeHistory } from "@/lib/backend/hutao"
import { isRecord } from "@/lib/backend/shared"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"

const t = text.hutao
const PAGE_SIZE = 20
const MODES = CHALLENGE_KINDS.map(value => ({ value, label: t.kinds[value] }))
const DATES = new Set(["at", "start_at", "end_at"])

export function ChallengeHistory({ uid }: { uid: number | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="tertiary" onPress={() => setOpen(true)}>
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
              <AlertDialog.Body className="flex max-h-[65vh] flex-col gap-3 overflow-x-clip overflow-y-auto px-1 text-[13px]">
                {open && <HistoryContents key={uid ?? "none"} currentUid={uid} />}
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" slot="close">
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

/** The account at the bottom left's seasons, by kind. */
function HistoryContents({ currentUid }: { currentUid: number | null }) {
  const [kind, setKind] = useState<ChallengeKind>("abyss")
  const tabs = useId()
  if (currentUid === null) return <EmptyState>{t.noAccount}</EmptyState>
  return (
    <>
      <Segmented
        mode="tab"
        idBase={tabs}
        label={t.challengeHistory}
        options={MODES}
        value={kind}
        onPick={setKind}
      />
      <TabFrame
        value={kind}
        order={CHALLENGE_KINDS}
        idBase={tabs}
        panelClassName="flex flex-col gap-3"
        render={shown => (
          <SeasonList key={`${currentUid}:${shown}`} uid={currentUid} kind={shown} />
        )}
      />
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
  if (seasons.length === 0) return <EmptyState>{t.noChallenges}</EmptyState>
  return (
    <>
      <ol className="flex flex-col gap-1.5">
        {seasons.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(entry => (
          <li key={entry.season}>
            <SeasonCard entry={entry} kind={kind} zone={serverZone(uid)} />
          </li>
        ))}
      </ol>
      <Pager page={page} pages={Math.ceil(seasons.length / PAGE_SIZE)} onPage={setPage} inDialog />
    </>
  )
}

type SeasonProps = { entry: Season; kind: ChallengeKind; zone: Zone }

function SeasonCard({ entry, kind, zone }: SeasonProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="rounded-[8px] border border-border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-3 py-2 text-left font-normal transition-colors duration-200 ease-[ease] hover:bg-default/60 motion-reduce:transition-none"
      >
        <ChevronRight
          aria-hidden
          className={cn("mg-fold-arrow size-3.5 flex-none text-muted", open && "rotate-90")}
        />
        {title(entry, kind, zone)}
      </button>
      <Fold open={open} id={id} className="px-3 pb-2">
        <Fields value={entry} />
      </Fold>
    </div>
  )
}

function title(entry: Season, kind: ChallengeKind, zone: Zone) {
  const start = typeof entry.start_at === "number" ? serverDay(entry.start_at, zone) : null
  const end = typeof entry.end_at === "number" ? serverDay(entry.end_at, zone) : null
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
        const label = text.hutao.fields[field] ?? field
        if (Array.isArray(item)) {
          return [
            <div key={field}>
              <dt className="font-normal">{label}</dt>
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
              <dt className="font-normal">{label}</dt>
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
