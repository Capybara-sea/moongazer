// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { LabeledSelect } from "@/components/LabeledSelect"
import { names } from "@/domain/gameData"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"

const t = text.loadouts

function setOptions(preferred: string[], exclude?: string) {
  const available = Object.keys(names.artifactSets).filter(key => key !== exclude)
  return [
    { value: "", label: exclude ? t.four : t.any },
    ...available
      .map(value => ({
        value,
        label: lookup("artifactSets", value).name,
        hint: preferred.includes(value) ? t.preferred : undefined,
      }))
      .sort((a, b) => Number(!!b.hint) - Number(!!a.hint) || a.label.localeCompare(b.label)),
  ]
}

type Props = { sets: string[]; preferred: string[]; onChange: (sets: string[]) => void }

export function SetSelectors({ sets, preferred, onChange }: Props) {
  return (
    <>
      <LabeledSelect
        fitList
        label={text.artifacts.set}
        value={sets[0] ?? ""}
        options={setOptions(preferred)}
        onChange={value => onChange(value ? [value] : [])}
      />
      {sets[0] && (
        <LabeledSelect
          fitList
          label={t.secondary}
          value={sets[1] ?? ""}
          options={setOptions(preferred, sets[0])}
          onChange={value => onChange([sets[0] ?? "", value].filter(Boolean))}
        />
      )}
    </>
  )
}
