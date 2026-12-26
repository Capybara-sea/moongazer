// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { EQUIP_FILTERS, type EquipFilter } from "@/domain/good"
import { text } from "@/i18n"
import { LabeledSelect } from "./LabeledSelect"

const OPTIONS = EQUIP_FILTERS.map(option => ({ value: option, label: text.equip[option] }))

/** "Equipped [All v]": all gear, only equipped or only unequipped. */
export function EquipSelect({
  value,
  onChange,
}: {
  value: EquipFilter
  onChange: (value: EquipFilter) => void
}) {
  return (
    <LabeledSelect
      label={text.equip.label}
      value={value}
      options={OPTIONS}
      onChange={next => {
        const picked = EQUIP_FILTERS.find(option => option === next)
        if (picked) onChange(picked)
      }}
    />
  )
}
