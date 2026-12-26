// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight } from "lucide-react"
import { memo, useMemo } from "react"
import { CharacterAvatar } from "@/components/CharacterAvatar"
import { CheckboxField } from "@/components/CheckboxField"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
import { Tag } from "@/components/Tag"
import type { Character } from "@/domain/good"
import {
  ALL_CHARACTERS,
  type Member,
  type RosterFilter,
  rosterFor,
  TIERS,
  type Tier,
  tierFor,
  visibleRoster,
} from "@/domain/loadouts/roster"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts
const choices = [
  { value: "auto", label: t.autoTier },
  { value: "liked", label: t.tiers.liked },
  { value: "favorite", label: t.tiers.favorite },
] as const

export function Roster({ characters }: { characters: readonly Character[] }) {
  const favorites = useLoadoutStore(s => s.settings.favorites)
  const filters = useLoadoutStore(s => s.rosterFilter)
  const roster = useMemo(() => rosterFor(characters), [characters])
  const shown = visibleRoster(roster, favorites, filters)
  function change(part: Partial<RosterFilter>) {
    useLoadoutStore.getState().filter({ rosterFilter: { ...filters, ...part } })
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.roster} className="flex flex-wrap gap-1.5">
          <FilterChip pressed={filters.tier === "all"} onPress={() => change({ tier: "all" })}>
            {text.characters.all}
          </FilterChip>
          {TIERS.map(tier => (
            <FilterChip key={tier} pressed={filters.tier === tier} onPress={() => change({ tier })}>
              {t.tiers[tier]}
            </FilterChip>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <CheckboxField
            label={t.owned}
            checked={filters.ownedOnly}
            onChange={ownedOnly => change({ ownedOnly })}
          />
          <SearchBox
            label={text.characters.search}
            value={filters.query}
            onChange={query => change({ query })}
          />
          <ShownCount shown={shown.length} total={roster.length} format={text.characters.shown} />
        </div>
      </div>
      <div className="space-y-0.5 text-[12px] leading-relaxed text-muted">
        <p>{t.tierHelp}</p>
        <p>{t.tierRule}</p>
      </div>
      {shown.length === 0 ? (
        <EmptyState action={<ClearFilters onPress={() => change(ALL_CHARACTERS)} />}>
          {text.characters.none}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,252px),1fr))] gap-3">
          {shown.map(({ member, name }) => (
            <PreferenceCard
              key={member.key}
              member={member}
              name={name}
              tier={tierFor(member, favorites)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

type Props = { member: Member; name: string; tier?: Tier }

const PreferenceCard = memo(function PreferenceCard({ member, name, tier }: Props) {
  const choice = tier === "liked" || tier === "favorite" ? tier : "auto"
  const heading = (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="contents">
        <CharacterAvatar characterKey={member.key} size="card" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="break-words font-semibold text-[15px] leading-[1.3]">{name}</span>
          {tier && <Tag tone={choice === "auto" ? "default" : "accent"}>{t.tiers[tier]}</Tag>}
        </span>
        {member.level === undefined ? (
          <span className="text-[12px] text-muted">{t.unowned}</span>
        ) : (
          <>
            <span className="tabular text-[12px] text-muted">
              {t.training(member.level, member.ascension)}
            </span>
            <span className="tabular text-[12px] text-muted">
              {text.characters.talents} {member.talent.auto} / {member.talent.skill} /{" "}
              {member.talent.burst}
            </span>
          </>
        )}
      </span>
      {member.level !== undefined && (
        <ChevronRight aria-hidden size={16} className="flex-none text-muted" />
      )}
    </span>
  )
  return (
    <Panel
      className={cn(
        "min-w-0 justify-between p-3.5 transition-colors motion-reduce:transition-none",
        choice === "favorite" && "border-accent",
      )}
    >
      {member.level === undefined ? (
        heading
      ) : (
        <button
          type="button"
          className="cursor-pointer rounded-[9px] text-left transition-colors hover:text-(--accent-text) focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"
          onClick={event => {
            event.currentTarget.closest('[data-page="loadouts"]')?.scrollTo({ top: 0 })
            useLoadoutStore.getState().filter({
              view: "character",
              character: member.key,
              review: undefined,
              focus: undefined,
            })
          }}
        >
          <span className="sr-only">{t.openBuild(name)}</span>
          {heading}
        </button>
      )}
      <Segmented
        label={t.tierLabel(name)}
        value={choice}
        options={choices}
        className="[&>button]:flex-1"
        onPick={value => useLoadoutStore.getState().setFavorite(member.key, value)}
      />
    </Panel>
  )
})
