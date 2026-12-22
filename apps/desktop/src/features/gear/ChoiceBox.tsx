// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Segmented } from "@/components/Segmented"
import type { GearBuild } from "@/domain/gear"
import { changeBy, type MemberGear } from "@/domain/gearTeam"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { kindName, priceOf, SOME, sizeText } from "./changes"
import { setsName } from "./names"
import { setKept } from "./picking"
import { whole } from "./Readings"

const t = text.gear.choice

type Props = { member: MemberGear; builds: readonly GearBuild[] }

/** Changing the pieces, by what it is for, or keeping them as they are. */
export function KeepChoice({ member, builds }: Props) {
  const { character, kept } = member
  const price = priceOf(member, builds)
  const change = price === "recharge" ? t.recharge : price === "sets" ? t.sets : t.other
  return (
    <Segmented
      label={t.label}
      value={kept ? "keep" : "change"}
      options={[
        { value: "change", label: change },
        { value: "keep", label: t.keep },
      ]}
      onPick={value => setKept(character.key, value === "keep")}
    />
  )
}

/** Why the pieces suggested lower the number and by how much, with the choice; none when they do not. */
export function ChoiceBox(props: Props) {
  const reason = reasonOf(props)
  if (!reason && !props.member.kept) return null
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[12px] px-3 py-1.5 text-[13px]",
        reason ? "bg-[color-mix(in_srgb,var(--warn)_14%,transparent)]" : "bg-surface-secondary",
      )}
    >
      <span className="tabular">{reason ?? text.gear.solo.keptLine}</span>
      <KeepChoice {...props} />
    </div>
  )
}

function reasonOf({ member, builds }: Props) {
  const { now, next, erFloor, by } = member
  const price = priceOf(member, builds)
  if (!price || !next) return undefined
  const size = sizeText(next.kind, changeBy(now, next) ?? 0)
  const number = kindName(next.kind)
  if (price === "recharge" && erFloor !== undefined) {
    const [from, to] = [now, next].map(({ stats }) => stats.enerRech_)
    const least = { min: erFloor }
    const below = t.belowFloor(
      whole("enerRech_", from ?? 0, least),
      whole("enerRech_", erFloor, least),
    )
    if ((to ?? 0) <= (from ?? 0) + SOME) return below
    return below + t.mends(whole("enerRech_", to ?? 0, least), size, number)
  }
  const build = builds.find(({ id }) => id === by)
  if (price === "sets" && build) return t.forSets(setsName(build.sets), number, size)
  return price === "limits" ? t.forLimits(number, size) : t.forMains(number, size)
}
