// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { X } from "lucide-react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CheckboxField } from "@/components/CheckboxField"
import { ColumnHeader } from "@/components/ColumnHeader"
import { EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { Segmented } from "@/components/Segmented"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { lookup } from "@/domain/names"
import type { Preset, RecipePlan } from "@/domain/recipePlan"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useRecipePlanStore } from "@/stores/recipePlanStore"
import { sourceText } from "./CookingPage"

const t = text.recipePlan
const c = text.cookingPage
const cell = "px-2.5 py-2 text-right"
const rowStyle = "border-separator border-t hover:bg-surface-secondary"
const presets: { value: Preset; label: string }[] = [
  { value: "520", label: t.portions(520) },
  { value: "2000", label: t.portions(2000) },
  { value: "birthday", label: t.birthday },
]

function count(n: number | undefined) {
  return n === undefined ? text.number.missing : formatNumber(n)
}

function Missing({ value }: { value: number | undefined }) {
  return (
    <td
      className={cn(
        cell,
        value === undefined ? "text-muted" : value ? "text-(--err)" : "text-(--ok)",
      )}
    >
      {count(value)}
    </td>
  )
}

type Dish = RecipePlan["dishes"][number]

function TargetInput({ row }: { row: Dish }) {
  const [empty, setEmpty] = useState(false)
  return (
    <input
      className="mg-field h-9 w-20 rounded-[9px] border bg-(--field-background) px-2 text-right tabular"
      aria-label={t.edit(row.dish.name)}
      inputMode="numeric"
      value={empty ? "" : row.target}
      onFocus={event => event.currentTarget.select()}
      onBlur={() => setEmpty(false)}
      onChange={event => {
        const next = event.currentTarget.value
        if (next === "") {
          setEmpty(true)
        } else if (/^[1-9]\d{0,6}$/.test(next)) {
          setEmpty(false)
          useRecipePlanStore.getState().setTarget(row.info.id, Number(next))
        }
      }}
    />
  )
}

export function DishTable({ plan, owned }: { plan: RecipePlan; owned: Set<string> | undefined }) {
  const preset = useRecipePlanStore(s => s.preset)
  const { setPreset, remove } = useRecipePlanStore.getState()
  return (
    <Panel>
      <CardHeader title={t.plan}>
        <span className="text-[12px] text-muted">{t.preset}</span>
        <Segmented label={t.preset} options={presets} value={preset} onPick={setPreset} />
      </CardHeader>
      <div className="text-[12px] text-muted">
        <p>{t.hint(lookup("materials", "StormcrestPie").name)}</p>
        {preset === "birthday" && <p>{t.birthdayHint}</p>}
      </div>
      {plan.dishes.length === 0 ? (
        <EmptyLine>{t.start}</EmptyLine>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-[13px] tabular">
            <thead>
              <tr>
                <ColumnHeader label={t.dish} />
                <ColumnHeader label={t.recipe} />
                <ColumnHeader label={t.rate} end />
                <ColumnHeader label={t.target} end />
                <ColumnHeader label={t.have} end />
                <ColumnHeader label={t.missing} end />
                <ColumnHeader label={t.attempts} end />
                <th />
              </tr>
            </thead>
            <tbody>
              {plan.dishes.map(row => {
                const { info, character, special, dish, percent, have, missing, cooks, unlearned } =
                  row
                return (
                  <tr key={info.id} className={rowStyle}>
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <GameIcon
                          icon={dish.icon}
                          label={dish.name}
                          className={cn("size-9 rounded-[7px]", iconTone(info.rarity))}
                        />
                        <div>
                          <div className="font-medium">{dish.name}</div>
                          <div className="flex flex-wrap items-center gap-1 text-[12px] text-muted">
                            {character.name}
                            {owned && !owned.has(special.character) && (
                              <Tag tone="warn">{c.specialFilters.notOwned}</Tag>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2">
                      <Tip
                        className="flex flex-col items-start gap-1"
                        content={
                          <span className="flex flex-col gap-1">
                            <span>{sourceText(info)}</span>
                            {info.ingredients.map(({ key, count }) => (
                              <span key={key}>
                                {c.ingredient(lookup("materials", key).name, count)}
                              </span>
                            ))}
                          </span>
                        }
                      >
                        {info.name}
                        {unlearned && <Tag tone="warn">{c.status.unlearned}</Tag>}
                      </Tip>
                    </td>
                    <td className={cell}>{percent}%</td>
                    <td className={cell}>
                      <TargetInput key={preset} row={row} />
                    </td>
                    <td className={cell}>{count(have)}</td>
                    <Missing value={have === undefined ? undefined : missing} />
                    <td className={cn(cell, "font-semibold")}>{formatNumber(cooks)}</td>
                    <td className="pr-1">
                      <Button
                        isIconOnly
                        variant="ghost"
                        className="btn-xs"
                        aria-label={t.remove(dish.name)}
                        onPress={() => remove(info.id)}
                      >
                        <X aria-hidden size={14} />
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

export function IngredientTable({ plan }: { plan: RecipePlan }) {
  const shortOnly = useRecipePlanStore(s => s.shortOnly) && plan.short !== undefined
  const rows = shortOnly ? plan.ingredients.filter(i => i.missing) : plan.ingredients
  return (
    <Panel>
      <CardHeader title={c.ingredients}>
        {plan.short !== undefined && plan.total > 0 && (
          <CheckboxField
            label={t.shortOnly}
            checked={shortOnly}
            onChange={shortOnly => useRecipePlanStore.getState().setFilters({ shortOnly })}
          />
        )}
      </CardHeader>
      {rows.length === 0 ? (
        <EmptyLine>{plan.total ? t.sufficient : t.complete}</EmptyLine>
      ) : (
        <table className="w-full text-[13px] tabular">
          <thead>
            <tr>
              <ColumnHeader label={t.ingredient} />
              <ColumnHeader label={t.need} end />
              <ColumnHeader label={t.have} end />
              <ColumnHeader label={t.missing} end />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, count: need, have, missing }) => {
              const { name, icon } = lookup("materials", key)
              return (
                <tr key={key} className={rowStyle}>
                  <td className="px-2.5 py-1.5">
                    <span className="flex items-center gap-2">
                      <GameIcon
                        icon={icon}
                        label={name}
                        className="size-7 rounded-[6px] bg-surface-secondary"
                      />
                      {name}
                    </span>
                  </td>
                  <td className={cell}>{formatNumber(need)}</td>
                  <td className={cell}>{count(have)}</td>
                  <Missing value={missing} />
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Panel>
  )
}
