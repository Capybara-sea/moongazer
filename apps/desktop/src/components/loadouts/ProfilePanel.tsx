// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { RotateCcw, SlidersHorizontal } from "lucide-react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CheckboxField } from "@/components/CheckboxField"
import { GameIcon } from "@/components/GameIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import {
  catalog,
  MAIN_KEYS,
  MAINS,
  type Preferences,
  type Profile,
  presetFor,
  SUBSTATS,
} from "@/domain/loadouts/profiles"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { rotationLabel, statLabel } from "./labels"
import { SetSelectors } from "./SetSelectors"

const t = text.loadouts

type Props = {
  profile: Profile
  byScore?: boolean
  acrossSets?: boolean
}

export function ProfilePanel({ profile, byScore = false, acrossSets = false }: Props) {
  const [editing, setEditing] = useState(false)
  const [choosingMains, setChoosingMains] = useState(false)
  const { key, sets, mains, weights } = profile
  const restricted = MAIN_KEYS.some(slot => !!mains[slot])
  const showMains = choosingMains || restricted
  const changed = useLoadoutStore(s => !!s.settings.overrides[key])
  const { edit } = useLoadoutStore.getState()
  const update = (patch: Partial<Preferences>) =>
    edit(key, { sets, mains, weights, rotation: profile.rotation, ...patch })
  const preset = presetFor(key)
  const avatar = lookup("characters", key)
  const preferred = preset?.sets ?? []
  return (
    <Panel>
      <CardHeader
        title={changed ? t.custom : t.preset}
        lead={
          <div className="flex items-center gap-2 text-[13px]">
            <GameIcon
              icon={avatar.icon}
              label={avatar.name}
              className="size-7 rounded-full bg-surface-secondary"
            />
            {avatar.name} <span className="text-muted">{preset && "Ysin"}</span>
          </div>
        }
      >
        {byScore && (
          <Button
            className="btn-s text-[12px]"
            variant="outline"
            onPress={() => setEditing(!editing)}
          >
            <SlidersHorizontal className="size-3.5" />
            {editing ? t.closeWeights : t.editWeights}
          </Button>
        )}
        {changed && (
          <Button
            className="btn-s text-[12px]"
            variant="outline"
            onPress={() => {
              setChoosingMains(false)
              edit(key, null)
            }}
          >
            <RotateCcw className="size-3.5" />
            {t.reset}
          </Button>
        )}
      </CardHeader>
      {byScore && !preset && (
        <p className="text-[13px] text-muted">{catalog ? t.fallback : t.unavailable}</p>
      )}
      {!!preset?.rotations?.length && (
        <div className="flex flex-wrap items-center gap-2">
          <LabeledSelect
            className="w-72 max-w-full"
            label={t.playstyle}
            value={profile.rotation ?? ""}
            options={[
              { value: "", label: t.automatic },
              ...preset.rotations.map(value => ({
                value,
                label: rotationLabel(key, value),
              })),
            ]}
            onChange={rotation => update({ rotation: rotation || undefined })}
          />
          {!acrossSets &&
            preferred.map(set => (
              <Button
                key={set}
                className="btn-s text-[12px]"
                variant={sets.length === 1 && sets[0] === set ? "secondary" : "outline"}
                onPress={() => update({ sets: [set] })}
              >
                <GameIcon
                  icon={lookup("artifactSets", set).icon}
                  label={lookup("artifactSets", set).name}
                  className="size-5"
                />
                {lookup("artifactSets", set).name}
              </Button>
            ))}
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(176px,1fr))] gap-2">
        {!acrossSets && (
          <SetSelectors sets={sets} preferred={preferred} onChange={sets => update({ sets })} />
        )}
        <CheckboxField
          label={t.lockMains}
          checked={showMains}
          onChange={checked => {
            setChoosingMains(checked)
            if (!checked && restricted) update({ mains: { sands: "", goblet: "", circlet: "" } })
          }}
        />
      </div>
      {showMains && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(176px,1fr))] gap-2">
          {MAIN_KEYS.map(slot => (
            <LabeledSelect
              key={slot}
              fitList
              label={text.game.slots[slot]}
              value={mains[slot]}
              options={[
                { value: "", label: t.any },
                ...MAINS[slot].map(value => ({ value, label: statLabel(value) })),
              ]}
              onChange={value => update({ mains: { ...mains, [slot]: value } })}
            />
          ))}
        </div>
      )}
      <p className="text-[12px] leading-relaxed text-muted">
        {byScore ? t.mainHint : acrossSets ? t.compareSetsHint : t.rotationHint}
      </p>
      {byScore &&
        (editing ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(155px,1fr))] gap-2">
            {SUBSTATS.map(stat => (
              <LabeledSelect
                fitList
                key={stat}
                label={statLabel(stat)}
                value={String(weights[stat] ?? 0)}
                options={Array.from({ length: 21 }, (_, i) => ({
                  value: String(i * 5),
                  label: String(i * 5),
                }))}
                onChange={value => update({ weights: { ...weights, [stat]: Number(value) } })}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-muted">{t.weights}</span>
            {Object.entries(weights)
              .filter(([, v]) => v > 0)
              .map(([stat, w]) => (
                <span key={stat} className="rounded-md bg-surface-secondary px-2 py-1">
                  {statLabel(stat)} <b className="tabular font-medium">{w}</b>
                </span>
              ))}
          </div>
        ))}
      {preset && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px]">
          {preset.weapons.length > 0 && (
            <span>
              <span className="mr-2 text-muted">{t.weapons}</span>
              {preset.weapons.map(name => lookup("weapons", name).name).join(" · ")}
            </span>
          )}
          {preset.teammates.length > 0 && (
            <span>
              <span className="mr-2 text-muted">{t.teammates}</span>
              {preset.teammates.map(name => lookup("characters", name).name).join(" · ")}
            </span>
          )}
        </div>
      )}
      {byScore && <p className="text-[12px] leading-relaxed text-muted">{t.weightInfo}</p>}
    </Panel>
  )
}
