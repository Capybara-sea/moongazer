// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useMemo } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CharacterPicker, Gear, SearchFilters } from "@/components/loadouts/Gear"
import { goTo, review } from "@/components/loadouts/labels"
import { Unavailable } from "@/components/loadouts/Unavailable"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import type { Character } from "@/domain/good"
import { equipped, optimize } from "@/domain/loadouts/optimize"
import { profileFor } from "@/domain/loadouts/profiles"
import { totalScore } from "@/domain/loadouts/score"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"

const t = text.loadouts
export function Team({ account, character }: { account: Account; character: Character }) {
  const settings = useLoadoutStore(s => s.settings)
  const search = useLoadoutStore(s => s.search)
  const { team } = useLoadoutStore.getState()
  const roster = useMemo(() => {
    const owned = settings.team.flatMap(key => account.characters.filter(c => c.key === key))
    return owned.length ? owned : [character]
  }, [settings.team, account.characters, character])
  const keys = roster.map(c => c.key)
  const rest = account.characters.filter(c => !keys.some(k => wielderKey(k) === wielderKey(c.key)))

  const profiles = useMemo(() => roster.map(c => profileFor(c.key, settings)), [roster, settings])
  const plan = useMemo(
    () => optimize(account.artifacts, profiles, search),
    [account.artifacts, profiles, search],
  )
  const current = roster.map(c => equipped(account.artifacts, c.key))
  const pieces = plan
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Panel>
        <CardHeader title={t.team}>
          {keys.length < 4 && rest.length > 0 && (
            <CharacterPicker
              characters={rest}
              value=""
              prompt={t.add}
              onChange={key => {
                if (key) team([...keys, key])
              }}
            />
          )}
        </CardHeader>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3">
          {roster.map((member, i) => (
            <div className="flex min-w-0 items-center gap-1.5" key={member.key}>
              <CharacterPicker
                value={member.key}
                characters={[member, ...rest]}
                onChange={key => team(keys.map((k, j) => (i === j ? key : k)))}
              />
              {keys.length > 1 && (
                <Button
                  variant="tertiary"
                  className="btn-s text-[12px]"
                  onPress={() => team(keys.filter(k => k !== member.key))}
                >
                  {t.remove}
                </Button>
              )}
            </div>
          ))}
        </div>
        <p className="text-[12px] text-muted">{t.teamNote}</p>
        <SearchFilters />
      </Panel>
      {!plan && <Unavailable inventory={account.artifacts} team={profiles} />}
      {pieces && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
          {profiles.map((profile, i) => {
            const build = pieces[i] ?? []
            const old = current[i] ?? []
            return (
              <Panel key={profile.key}>
                <CardHeader title={lookup("characters", profile.key).name}>
                  <Button
                    variant="outline"
                    className="btn-s text-[12px]"
                    onPress={() => goTo("character", profile.key)}
                  >
                    {t.character}
                  </Button>
                  <Button
                    className="btn-s text-[12px]"
                    variant="outline"
                    onPress={() => review(profile.key, build, "team")}
                  >
                    {t.toApply}
                  </Button>
                </CardHeader>
                <div className="flex flex-wrap justify-between gap-1 text-[13px]">
                  <span className="text-muted">{t.beforeTeam}</span>
                  <span className="tabular font-medium">
                    {t.score} {old.length === 5 ? totalScore(old, profile.weights).toFixed(1) : "—"}{" "}
                    → {totalScore(build, profile.weights).toFixed(1)}
                  </span>
                </div>
                {build.map(piece => (
                  <div className="border-separator border-t pt-2" key={piece.slotKey}>
                    <Gear piece={piece} profile={profile} kept={old.includes(piece)} byScore />
                  </div>
                ))}
              </Panel>
            )
          })}
        </div>
      )}
    </div>
  )
}
