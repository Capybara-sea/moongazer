// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CardHeader } from "@/components/CardHeader"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { type Artifact, SLOTS } from "@/domain/good"
import { missingRequirements } from "@/domain/loadouts/optimize"
import { mainFor, type Profile } from "@/domain/loadouts/profiles"
import { totalScore } from "@/domain/loadouts/score"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { Gear } from "./Gear"
import { analyzePiece, statLabel } from "./labels"

const t = text.loadouts
export function Unavailable({ inventory, team }: { inventory: Artifact[]; team: Profile[] }) {
  const search = useLoadoutStore(s => s.search)
  const reasons = missingRequirements(inventory, team, search).flatMap(
    ({ profile, missing, sets, overlap }) => {
      const slots = missing.map(slot => {
        const main = mainFor(slot, profile)
        return main ? `${text.game.slots[slot]} (${statLabel(main)})` : text.game.slots[slot]
      })
      const parts = sets.map(({ key, available, required }) =>
        t.setCoverage(lookup("artifactSets", key).name, available, required),
      )
      if (slots.length) parts.unshift(t.missingSlots(slots.join(" / ")))
      if (overlap) parts.push(t.setOverlap)
      if (!parts.length) return []
      if (team.length > 1) parts.unshift(lookup("characters", profile.key).name)
      return [parts.join(" · ")]
    },
  )
  return <Notice tone="warn" title={t.noSet} detail={reasons.join(" / ") || t.contested} />
}

type Props = {
  profile: Profile
  scoring: boolean
  current: Artifact[]
  damage: string
  rarity?: string
  recharge?: string
}

export function CurrentBuild({ profile, scoring, current, damage, rarity, recharge }: Props) {
  if (!current.length) return null
  return (
    <Panel>
      <CardHeader title={t.current}>
        {current.length === 5 && (
          <div className="tabular flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {scoring && (
              <span>
                {t.score} <b>{totalScore(current, profile.weights).toFixed(1)}</b>
              </span>
            )}
            {rarity && (
              <span>
                {t.buildRarity} <b>{rarity}</b>
              </span>
            )}
            <span>
              {t.damage} <b>{damage}</b>
            </span>
            {recharge && (
              <span>
                {text.game.stats.enerRech_} <b>{recharge}</b>
              </span>
            )}
          </div>
        )}
      </CardHeader>
      {SLOTS.map(slot => {
        const item = current.find(p => p.slotKey === slot)
        return (
          item && (
            <div
              className="flex flex-wrap items-center gap-3 border-separator border-t pt-3"
              key={slot}
            >
              <div className="min-w-0 flex-[1_1_280px]">
                <Gear piece={item} profile={scoring ? profile : undefined} />
              </div>
              <Button
                variant="outline"
                className="btn-s text-[12px]"
                onPress={() => analyzePiece(item, profile.key)}
              >
                {t.detail}
              </Button>
            </div>
          )
        )
      })}
    </Panel>
  )
}
