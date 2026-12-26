// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Notice } from "@/components/Notice"
import { Segmented } from "@/components/Segmented"
import type { Account } from "@/domain/account"
import type { Character } from "@/domain/good"
import { text } from "@/i18n"
import { type Objective, useLoadoutStore } from "@/stores/loadoutStore"
import { Comparison } from "./Comparison"
import { SearchFilters } from "./Gear"
import { OdetteControls } from "./OdetteControls"
import { ProfilePanel } from "./ProfilePanel"
import { SearchStatus, useBuildSearch } from "./useBuildSearch"

const t = text.loadouts

type Props = { account: Account; character: Character }
export function CharacterBuild({ account, character }: Props) {
  const ready = useLoadoutStore(s => s.ready)
  const error = useLoadoutStore(s => s.error)
  const result = useBuildSearch(account, character, ready)
  const { objective, profile, filters, pending, pieces, rotation } = result
  const exact = objective === "byAStar"
  const options: Objective[] = ["byDamage", "bySets"]
  if (character.key === "Odette") options.push("byAStar")
  options.push("byScore")
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {error && <Notice tone="err" title={ready ? t.saveFailed : t.loadFailed} detail={error} />}
      {ready && (
        <>
          {!exact && (
            <ProfilePanel
              key={profile.key}
              profile={result.preferences}
              byScore={objective === "byScore"}
              acrossSets={objective === "bySets"}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {exact ? (
              <p className="flex-1 text-[13px] text-muted">{t.aStarScope}</p>
            ) : (
              <SearchFilters />
            )}
            <Segmented
              label={t.objective}
              value={objective}
              options={options.map(value => ({ value, label: t[value] }))}
              onPick={objective => useLoadoutStore.getState().filter({ objective })}
            />
          </div>
          {exact && <OdetteControls key={JSON.stringify(filters)} applied={filters} />}
          <SearchStatus result={result} inventory={account.artifacts} />
          {!pending && (
            <Comparison
              account={account}
              character={character}
              profile={{ ...profile, sets: exact ? [] : profile.sets, rotation }}
              pieces={pieces ?? []}
              source={objective}
              filters={exact ? filters : undefined}
            />
          )}
        </>
      )}
    </div>
  )
}
