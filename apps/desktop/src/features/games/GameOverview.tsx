// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronRight } from "lucide-react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import { RollingNumber } from "@/components/RollingNumber"
import { UidLine } from "@/components/UidLine"
import { type GameItem, gameItem, rarity } from "@/domain/gameCatalog"
import { importedAt, pullRow, teamRow } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { Game, GameProfile } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { iconUrl } from "@/lib/iconUrl"
import { navigate } from "@/lib/route"
import { ItemArt, Quality, Row } from "./GameCards"

const t = text.games
const sections = ["characters", "weapons", "gear", "pulls"] as const
type Section = (typeof sections)[number]

function Cover({ game, profile }: { game: Game; profile?: GameProfile }) {
  const [ready, setReady] = useState(false)
  return (
    <div className="glass-inset relative isolate flex min-h-[155px] flex-col justify-end gap-1 overflow-hidden rounded-[14px] bg-linear-to-br from-(--accent-soft) to-surface-secondary p-4">
      <div
        className={cn(
          "absolute inset-0 -z-10 transition-opacity duration-300 motion-reduce:transition-none",
          !ready && "opacity-0",
        )}
      >
        <img
          src={iconUrl(`Nanoka_banner_${game}`)}
          alt=""
          draggable={false}
          decoding="sync"
          onLoad={() => setReady(true)}
          className="size-full object-cover object-[center_35%]"
        />
        <div className="absolute inset-0 bg-(image:--name-card-shade)" />
      </div>
      <h2
        className={cn(
          "font-semibold text-[22px] leading-tight",
          ready && "text-white [text-shadow:var(--name-card-text-shadow)]",
        )}
      >
        {t[game].title}
      </h2>
      {profile ? (
        <UidLine
          uid={profile.uid}
          className={cn(
            "text-[12px] text-muted",
            ready && "text-white [text-shadow:var(--name-card-text-shadow)]",
          )}
          buttonClassName={cn("size-6", ready && "hover:bg-white/15")}
        />
      ) : (
        <span
          className={cn(
            "text-[13px] text-muted",
            ready && "text-white [text-shadow:var(--name-card-text-shadow)]",
          )}
        >
          {t.noFile}
        </span>
      )}
    </div>
  )
}

function firstItem(game: Game, profile: GameProfile, key: Section): GameItem | undefined {
  if (key === "pulls") {
    const pull = profile.pulls[0]
    return pull && pullRow(game, pull)
  }
  if (key === "gear") {
    const piece = profile.inventory.gear[0]
    return (
      piece && {
        ...gameItem(game, "sets", piece.set, piece.slot),
        quality: rarity(game, piece.rarity),
      }
    )
  }
  const item = profile.inventory[key][0]
  return item && gameItem(game, key, item.key)
}

export function GameSummary({ game, profile }: { game: Game; profile?: GameProfile }) {
  const inventory = profile?.inventory
  return (
    <Panel aria-label={t[game].title} className="gap-4 rounded-[18px] p-4">
      <div className="grid gap-4 min-[860px]:grid-cols-[minmax(220px,2fr)_3fr]">
        <Cover game={game} profile={profile} />
        <div className="grid grid-cols-2 gap-3">
          {sections.map(key => {
            const count = key === "pulls" ? profile?.pulls.length : inventory?.[key].length
            const item = profile && firstItem(game, profile, key)
            return (
              <button
                key={key}
                type="button"
                onClick={() => navigate(game, key)}
                className="glass-inset flex min-w-0 cursor-pointer items-center gap-3 rounded-[12px] bg-surface-secondary px-3.5 py-2.5 text-left transition-colors duration-200 hover:bg-default focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"
              >
                {item && <ItemArt item={item} className="size-10" />}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[13px] text-muted leading-tight">{t[game][key]}</span>
                  <span className="font-semibold text-[24px] tabular leading-[1.3]">
                    {count || (key === "gear" && inventory?.fullDiscs) ? (
                      <RollingNumber value={count ?? 0} />
                    ) : (
                      text.number.missing
                    )}
                  </span>
                </span>
                <ChevronRight aria-hidden size={14} className="flex-none text-muted" />
              </button>
            )
          })}
        </div>
      </div>
      {profile && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[12px] text-muted tabular">
          <span>{t.imported}</span>
          <span>
            {t.inventory} · {importedAt(profile.inventoryAt)}
          </span>
          <span>
            {t[game].pulls} · {importedAt(profile.pullsAt)}
          </span>
          <div className="ml-auto flex flex-wrap gap-4">
            {(["materialTypes", "shards", "jade"] as const).map(key => {
              const count = profile.inventory[key]
              return (
                count !== null && (
                  <span key={key}>
                    {t[key]}{" "}
                    <strong className="font-semibold text-foreground">{formatNumber(count)}</strong>
                  </span>
                )
              )
            })}
          </div>
        </div>
      )}
    </Panel>
  )
}

function ViewAll({ game, view }: { game: Game; view: Section }) {
  return (
    <Button variant="tertiary" size="sm" className="btn-s" onPress={() => navigate(game, view)}>
      {t.viewAll}
      <ChevronRight size={14} aria-hidden />
    </Button>
  )
}

export function GameOverview({ game, profile }: { game: Game; profile: GameProfile }) {
  const { inventory, pulls } = profile
  const team = game === "zzz" && inventory.team.length > 0
  return (
    <>
      {team ? (
        <Panel>
          <CardHeader title={t.team}>
            <ViewAll game={game} view="characters" />
          </CardHeader>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
            {inventory.team.map(member => {
              const row = teamRow(member)
              return (
                <div
                  key={member.key}
                  className="glass-inset flex flex-col gap-3 rounded-[12px] bg-surface-secondary p-3.5"
                >
                  <div className="flex items-center gap-2.5">
                    <ItemArt item={row} className="size-11" />
                    <span className="font-semibold text-[15px] wrap-anywhere">{row.title}</span>
                    <Quality value={row.quality} />
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-(--separator) border-t pt-2.5 text-[12px] text-muted tabular">
                    {row.details.map(detail => (
                      <span key={detail} className="wrap-anywhere">
                        {detail}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </Panel>
      ) : (
        inventory.characters.length > 0 && (
          <Panel>
            <CardHeader title={t[game].characters}>
              <ViewAll game={game} view="characters" />
            </CardHeader>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(125px,1fr))] gap-2.5">
              {inventory.characters
                .toSorted((a, b) => b.level - a.level)
                .slice(0, 6)
                .map(c => {
                  const item = gameItem(game, "characters", c.key)
                  return (
                    <div
                      key={c.key}
                      className="glass-inset flex min-w-0 items-center gap-2.5 rounded-[12px] bg-surface-secondary p-2.5"
                    >
                      <ItemArt item={item} className="size-10" />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-medium text-[13px]">{item.title}</span>
                        <span className="text-[12px] text-muted tabular">
                          {t.level} {c.level}
                        </span>
                      </div>
                    </div>
                  )
                })}
            </div>
          </Panel>
        )
      )}
      {pulls.length > 0 && (
        <Panel>
          <CardHeader title={t.newest}>
            <ViewAll game={game} view="pulls" />
          </CardHeader>
          <div className="divide-y divide-(--separator)">
            {pulls.slice(0, 5).map(p => (
              <Row key={p.id} row={pullRow(game, p)} />
            ))}
          </div>
        </Panel>
      )}
    </>
  )
}
