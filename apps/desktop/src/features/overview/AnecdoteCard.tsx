// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { Bar } from "@/components/Bar"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine } from "@/components/EmptyState"
import { LinkButton } from "@/components/LinkButton"
import { Panel } from "@/components/Panel"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { ANECDOTE_REWARD, type AnecdoteView, anecdoteView } from "@/domain/anecdotes"
import { PARTS } from "@/features/collection/parts"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatMonthDay, formatNumber, formatTime } from "@/lib/format"
import { navigate } from "@/lib/route"

/** Recorded anecdotes, the seal reward's progress and the last wish, side by side in one card. */
export function AnecdoteCard({ account }: { account: Account }) {
  const anecdotes = account.anecdotes
  const view = useMemo(() => anecdoteView(account), [account])
  return (
    <Panel aria-label={text.anecdotes.title} className="gap-2">
      <CardHeader title={text.anecdotes.title}>
        <LinkButton
          label={text.anecdotes.open}
          onPress={() => navigate("collection", PARTS.anecdotes)}
        />
      </CardHeader>
      <div className="flex flex-wrap items-center gap-7">
        {anecdotes && view ? (
          <>
            <Recorded view={view} />
            {view.seals.reward && <Seals {...view.seals.reward} />}
            <LastWish at={anecdotes.lastWish} />
          </>
        ) : (
          <EmptyLine className="p-0">{text.snapshot.notRead}</EmptyLine>
        )}
      </div>
    </Panel>
  )
}

function Recorded({ view }: { view: AnecdoteView }) {
  return (
    <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-muted">{text.anecdotes.recorded}</span>
        <span className="tabular">
          <span className="font-semibold text-[20px]">{formatNumber(view.recorded)}</span>
          <span className="text-[13px] text-muted"> / {formatNumber(view.total)}</span>
        </span>
      </div>
      <Bar value={view.total > 0 ? view.recorded / view.total : 0} />
      <span className="text-[11px] text-muted">{text.anecdotes.detail(view.waiting)}</span>
    </div>
  )
}

type Props = { claimed: number; progress: number; target: number; full: boolean }

function Seals({ claimed, progress, target, full }: Props) {
  return (
    <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-2">
          <span className="text-[13px] text-muted">{text.anecdotes.seals}</span>
          {full && <Tag tone="gold">{text.anecdotes.claimable}</Tag>}
        </span>
        <span className="tabular font-semibold text-[16px]">
          {progress} / {target}
        </span>
      </div>
      <span aria-hidden className="flex h-3 items-center gap-1.25">
        {Array.from({ length: target }, (_, i) => i).map(seal => (
          <span
            key={seal}
            className={cn(
              "h-3 max-w-6 flex-1 rounded-[3px] border transition-colors duration-200 motion-reduce:transition-none",
              seal < progress ? "border-(--gold-fg) bg-(--gold-fg)" : "border-(--field-border)",
            )}
          />
        ))}
      </span>
      <span className={cn("text-[11px]", full ? "text-(--gold-fg)" : "text-muted")}>
        {text.anecdotes.sealsDetail(
          Math.max(target - progress, 0),
          claimed,
          ANECDOTE_REWARD.primogems,
        )}
      </span>
    </div>
  )
}

function LastWish({ at }: { at: number | undefined }) {
  return (
    <div className="flex min-w-0 flex-[0_1_200px] flex-col gap-1.5">
      <span className="text-[13px] text-muted">{text.anecdotes.lastWish}</span>
      {at ? (
        <Tip className="tabular font-semibold text-[16px]" content={formatDateTime(at)}>
          {`${formatMonthDay(at)} ${formatTime(at)}`}
        </Tip>
      ) : (
        <span className="font-semibold text-[16px] text-muted">{text.anecdotes.never}</span>
      )}
      <span className="text-[11px] text-muted">{text.anecdotes.lastWishNote}</span>
    </div>
  )
}
