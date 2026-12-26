// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Minus, Plus, RotateCcw } from "lucide-react"
import { type ReactNode, useEffect, useId, useMemo, useState } from "react"
import { HEADER_CELL } from "@/components/ColumnHeader"
import { GameIcon } from "@/components/GameIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import { Segmented } from "@/components/Segmented"
import { Switch } from "@/components/Switch"
import { TabFrame } from "@/components/TabFrame"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { lastMonthlyReset, serverZone, type Zone } from "@/domain/gameTime"
import { lookup } from "@/domain/names"
import { budgetWishes, wishBudget } from "@/domain/wishBudget"
import { type PoolSummary, RADIANCE_START } from "@/domain/wishes"
import {
  type CharacterState,
  chanceWithin,
  characterArrivals,
  meanWishes,
  refundPerWish,
  STRATEGIES,
  type Strategy,
  strategySteps,
  type WeaponState,
  weaponArrivals,
} from "@/domain/wishOdds"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { CalcTargets, type Target, targetCopies } from "./CalcTargets"
import { ChanceBar, StepChip } from "./calcParts"

const t = text.wishes.calc
const MODES = ["simple", "multi"] as const

type Props = {
  pools: readonly PoolSummary[]
  account: Account | undefined
  /** The Epitomized Path's points the records view goes by. */
  fate: number
}

/** The bag's currencies worked out in wishes, and what those wishes likely bring. */
export function WishCalc({ pools, account, fate }: Props) {
  const [genesis, setGenesis] = useState(true)
  const [refund, setRefund] = useState(true)
  const [extra, setExtra] = useState(0)
  const [mode, setMode] = useState<"simple" | "multi">("simple")
  const tabs = useId()
  const [strategy, setStrategy] = useState<Strategy>(0)
  const [targets, setTargets] = useState<Target[]>([])
  const character = pools.find(pool => pool.key === "character")
  const weapon = pools.find(pool => pool.key === "weapon")
  const recorded: { character: CharacterState; weapon: WeaponState } = {
    character: {
      pity: character?.pity ?? 0,
      guaranteed: character?.guaranteed ?? false,
      radiance: character?.radiance ?? RADIANCE_START,
    },
    weapon: { pity: weapon?.pity ?? 0, guaranteed: weapon?.guaranteed ?? false, fate },
  }
  // Edits hold only while the records stay as they were: new wishes read in
  // change the pity, and kept edits would hide that for good.
  const base = JSON.stringify(recorded)
  const [edits, setEdits] = useState<{ base: string; state: typeof recorded } | null>(null)
  const edited = edits?.base === base ? edits.state : null
  const state = edited ?? recorded

  const month = useMonthlyReset(serverZone(account?.player?.uid))
  // Any moment of the month gives the same budget, so its reset stands in for now.
  const budget = useMemo(() => wishBudget(account, month), [account, month])
  const parts = budgetWishes(budget, genesis)
  const perWish = refundPerWish(budget.fourStars > 0 ? budget.maxed / budget.fourStars : 0)
  const have = parts.total
  const raw = have + extra
  // Shown on the refund's row whether it is counted or not.
  const returned = Math.floor(raw / (1 - perWish.fates)) - raw
  const total = refund ? raw + returned : raw

  const copies = { characters: 0, weapons: 0 }
  const counts = targetCopies(targets, account)
  for (const [i, target] of targets.entries()) copies[target.kind] += counts[i] ?? 0
  const characterCopies = Math.max(7, mode === "multi" ? copies.characters : 0)
  const weaponCopies = Math.max(5, mode === "multi" ? copies.weapons : 0)
  const c = state.character
  const w = state.weapon
  const characters = useMemo(
    () =>
      characterArrivals(
        { pity: c.pity, guaranteed: c.guaranteed, radiance: c.radiance },
        characterCopies,
      ),
    [c.pity, c.guaranteed, c.radiance, characterCopies],
  )
  const weapons = useMemo(
    () => weaponArrivals({ pity: w.pity, guaranteed: w.guaranteed, fate: w.fate }, weaponCopies),
    [w.pity, w.guaranteed, w.fate, weaponCopies],
  )
  const odds = (chars: number, weaps: number) => ({
    chance: chanceWithin(characters, chars, weapons, weaps, total),
    mean: Math.round(meanWishes(characters, chars, weapons, weaps)),
  })
  const edit = (change: (s: typeof recorded) => typeof recorded) =>
    setEdits({ base, state: change(state) })

  const resources: { key: string; have: number; side: ReactNode; dim?: boolean }[] = [
    { key: "IntertwinedFate", have: budget.fates, side: t.pulls(parts.fates) },
    { key: "Primogem", have: budget.primogems, side: t.pulls(parts.primogems) },
    { key: "MasterlessStarglitter", have: budget.starglitter, side: t.pulls(parts.starglitter) },
    {
      key: "MasterlessStardust",
      have: budget.stardust,
      side: budget.stardustRead ? (
        t.stardust(parts.stardust)
      ) : (
        <Tip content={t.stardustGuess}>{t.stardust(parts.stardust)}</Tip>
      ),
    },
    {
      key: "GenesisCrystal",
      have: budget.genesis,
      dim: !genesis,
      side: (
        <CountButton
          on={genesis}
          label={t.genesisLabel}
          wishes={budgetWishes(budget, true).genesis}
          onToggle={() => setGenesis(!genesis)}
        />
      ),
    },
  ]

  // Right in the tab panel, so that the column without glass comes in with the card (TabFrame's PARTS).
  return (
    <>
      <section
        aria-label={t.title}
        className="grid items-start gap-4 [grid-template-columns:300px_minmax(0,1fr)] max-[860px]:grid-cols-1"
      >
        <Panel className="gap-3 p-4">
          <div className="flex flex-col gap-0.5 rounded-[12px] bg-(--accent-soft) px-3 py-3">
            <span className="text-[12px] text-muted">{t.total}</span>
            <span className="flex items-baseline gap-1.5">
              <span className="font-semibold text-[32px] leading-[1.1] tabular">
                {formatNumber(total)}
              </span>
              <span className="text-[14px]">{t.unit}</span>
            </span>
            <span className="text-[12px] text-muted tabular">
              {[
                `${t.parts.have} ${formatNumber(have)}`,
                ...(refund ? [`${t.parts.refund} ${formatNumber(returned)}`] : []),
                ...(extra > 0 ? [`${t.parts.extra} ${formatNumber(extra)}`] : []),
              ].join(" + ")}
            </span>
            <span className="text-[12px] text-muted">{t.acquaint(budget.acquaint)}</span>
          </div>
          <ul className="flex flex-col">
            {resources.map(row => {
              const { name, icon } = lookup("materials", row.key)
              return (
                <li
                  key={row.key}
                  className={cn(
                    "flex h-[38px] items-center gap-2 border-(--separator) border-b px-1",
                    row.dim && "opacity-75",
                  )}
                >
                  <GameIcon icon={icon} label={name} className="size-[30px] rounded-[6px]" />
                  <b className="font-semibold text-[14px] tabular">{formatNumber(row.have)}</b>
                  <span className="flex-1" />
                  <span className="text-[12px] text-muted tabular">{row.side}</span>
                </li>
              )
            })}
            <li
              className={cn(
                "flex h-[38px] items-center gap-2 border-(--separator) border-b px-1",
                !refund && "opacity-75",
              )}
            >
              <GameIcon
                icon={lookup("materials", "MasterlessStarglitter").icon}
                label={t.refund}
                className="size-[30px] rounded-[6px]"
              />
              <Tip
                content={t.refundNote(
                  perWish.starglitter.toFixed(2),
                  budget.maxed,
                  budget.fourStars,
                )}
              >
                <b className="font-semibold text-[14px]">{t.refund}</b>
              </Tip>
              <span className="flex-1" />
              <CountButton
                on={refund}
                label={t.refundLabel}
                wishes={returned}
                onToggle={() => setRefund(!refund)}
              />
            </li>
          </ul>
          <div className="flex items-center gap-2">
            <span className="mr-auto flex flex-col">
              <b className="font-semibold text-[13px]">{t.extra}</b>
              <span className="text-[11px] text-muted">{t.extraHint}</span>
            </span>
            <span className="mg-field flex items-center rounded-[8px] border bg-field">
              <button
                type="button"
                aria-label={t.extraDec}
                onClick={() => setExtra(Math.max(0, extra - 10))}
                className="flex h-8 w-[30px] cursor-pointer items-center justify-center text-muted"
              >
                <Minus aria-hidden size={14} />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                aria-label={t.extra}
                value={extra}
                onChange={e =>
                  setExtra(clamp(e.currentTarget.valueAsNumber, Number.MAX_SAFE_INTEGER))
                }
                className="h-8 min-w-12 bg-transparent px-1 [field-sizing:content] text-center font-semibold text-[14px] tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                type="button"
                aria-label={t.extraInc}
                onClick={() => setExtra(extra + 10)}
                className="flex h-8 w-[30px] cursor-pointer items-center justify-center text-muted"
              >
                <Plus aria-hidden size={14} />
              </button>
            </span>
          </div>
          <span aria-hidden className="h-px bg-(--separator)" />
          <div className="flex items-start gap-2">
            <span className="mr-auto flex flex-col">
              <b className="font-semibold text-[13px]">{t.pityTitle}</b>
              <span className="text-[11px] text-muted">{t.pityHint}</span>
            </span>
            {edited && (
              <Tip content={t.pityReset} className="contents">
                <Button
                  variant="ghost"
                  isIconOnly
                  aria-label={t.pityReset}
                  onPress={() => setEdits(null)}
                  className="btn-s min-w-0 flex-none text-muted hover:text-foreground"
                >
                  <RotateCcw aria-hidden />
                </Button>
              </Tip>
            )}
          </div>
          <PityFields
            title={text.wishes.pools.character}
            pity={c.pity}
            of={90}
            guaranteed={c.guaranteed}
            third={{ label: t.fields.radiance, value: c.radiance, of: 3 }}
            onPity={pity => edit(s => ({ ...s, character: { ...s.character, pity } }))}
            onGuaranteed={g => edit(s => ({ ...s, character: { ...s.character, guaranteed: g } }))}
            onThird={radiance => edit(s => ({ ...s, character: { ...s.character, radiance } }))}
          />
          <PityFields
            title={text.wishes.pools.weapon}
            pity={w.pity}
            of={80}
            guaranteed={w.guaranteed}
            third={{ label: t.fields.fate, value: w.fate, of: 1 }}
            onPity={pity => edit(s => ({ ...s, weapon: { ...s.weapon, pity } }))}
            onGuaranteed={g => edit(s => ({ ...s, weapon: { ...s.weapon, guaranteed: g } }))}
            onThird={value => edit(s => ({ ...s, weapon: { ...s.weapon, fate: value } }))}
          />
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Segmented
            mode="tab"
            idBase={tabs}
            label={t.modeLabel}
            value={mode}
            options={MODES.map(m => ({ value: m, label: t.modes[m] }))}
            onPick={setMode}
            className="grid grid-cols-2"
          />
          <TabFrame
            value={mode}
            order={MODES}
            idBase={tabs}
            render={shown =>
              shown === "simple" ? (
                <SimpleTable
                  strategy={strategy}
                  onStrategy={setStrategy}
                  total={total}
                  odds={odds}
                />
              ) : (
                <CalcTargets
                  account={account}
                  targets={targets}
                  onTargets={setTargets}
                  odds={odds}
                />
              )
            }
          />
        </div>
      </section>
      <p className="text-[11px] text-muted leading-[1.6]">{t.model}</p>
    </>
  )
}

/** The latest monthly reset on the server `zone`, moving on once the next one passes. */
function useMonthlyReset(zone: Zone) {
  const [month, setMonth] = useState(() => lastMonthlyReset(Date.now(), zone))
  useEffect(() => {
    const update = () => setMonth(lastMonthlyReset(Date.now(), zone))
    update()
    // Polled, not timed to the reset: a timer can't wait a month, and sleep holds it back.
    const timer = setInterval(update, 60_000)
    return () => clearInterval(timer)
  }, [zone])
  return month
}

type CountProps = { on: boolean; label: string; wishes: number; onToggle: () => void }

/** Whether a source of wishes is counted: its wishes, as the other rows, and a switch. */
function CountButton({ on, label, wishes, onToggle }: CountProps) {
  return (
    <span className="flex items-center gap-2">
      <span className="text-[12px] text-muted tabular">{t.pulls(wishes)}</span>
      <Switch checked={on} label={label} onChange={onToggle} />
    </span>
  )
}

const clamp = (value: number, max: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0

type PityProps = {
  title: string
  pity: number
  of: number
  guaranteed: boolean
  third: { label: string; value: number; of: number }
  onPity: (pity: number) => void
  onGuaranteed: (guaranteed: boolean) => void
  onThird: (value: number) => void
}

/** A banner's pity, guarantee and third count (Capturing Radiance or Fate Points), editable. */
function PityFields({
  title,
  pity,
  of,
  guaranteed,
  third,
  onPity,
  onGuaranteed,
  onThird,
}: PityProps) {
  const field =
    "flex min-w-0 flex-col items-start rounded-[8px] border bg-field px-2 py-1 text-left"
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{title}</span>
      <div className="grid grid-cols-3 gap-1.5">
        <label className={cn("mg-field", field)}>
          <span className="text-[10px] text-muted">{t.fields.pity}</span>
          <input
            type="number"
            min={0}
            max={of - 1}
            value={pity}
            onChange={e => onPity(clamp(e.currentTarget.valueAsNumber, of - 1))}
            className="w-full bg-transparent font-semibold text-[14px] tabular outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
        </label>
        <button
          type="button"
          aria-pressed={guaranteed}
          onClick={() => onGuaranteed(!guaranteed)}
          className={cn(field, "cursor-pointer border-(--field-border)")}
        >
          <span className="text-[10px] text-muted">{t.fields.guarantee}</span>
          <span
            className={cn(
              "font-semibold text-[14px]",
              guaranteed ? "text-(--accent-text)" : "text-foreground",
            )}
          >
            {guaranteed ? t.guaranteed : t.small}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onThird((third.value + 1) % (third.of + 1))}
          className={cn(field, "cursor-pointer border-(--field-border)")}
        >
          <span className="text-[10px] text-muted">{third.label}</span>
          <span className="font-semibold text-[14px] tabular">
            {third.value} / {third.of}
          </span>
        </button>
      </div>
    </div>
  )
}

type Odds = (characters: number, weapons: number) => { chance: number; mean: number }

/** The strategy's steps for the banners' featured character and weapon, each with its chance. */
function SimpleTable({
  strategy,
  onStrategy,
  total,
  odds,
}: {
  strategy: Strategy
  onStrategy: (strategy: Strategy) => void
  total: number
  odds: Odds
}) {
  const fateIcon = lookup("materials", "IntertwinedFate").icon
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <LabeledSelect
          label={t.strategy}
          value={String(strategy)}
          options={STRATEGIES.map(s => ({ value: String(s), label: t.strategyLabel(s) }))}
          onChange={value => onStrategy(STRATEGIES.find(s => String(s) === value) ?? 0)}
          className="w-[180px]"
        />
        <span className="text-[12px] text-muted">{t.strategyNote(strategy)}</span>
      </div>
      <table className="w-full border-separate border-spacing-y-1 text-[13px] tabular">
        <thead>
          <tr>
            <th scope="col" className={cn(HEADER_CELL, "w-[150px]")}>
              {t.target}
            </th>
            <th scope="col" className={HEADER_CELL}>
              {t.chance(total)}
            </th>
            <th scope="col" className={cn(HEADER_CELL, "w-[140px] text-right")}>
              {t.mean}
            </th>
          </tr>
        </thead>
        <tbody>
          {strategySteps(strategy).map(step => {
            const { chance, mean } = odds(step.characters, step.weapons)
            return (
              <tr
                key={`${step.characters}-${step.weapons}`}
                data-rise
                className={cn(chance < 0.01 && "opacity-50")}
              >
                <th
                  scope="row"
                  className="rounded-l-[8px] bg-surface-secondary px-3 py-1.5 text-left font-normal"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {step.characters > 0 && (
                      <StepChip kind="characters" count={step.characters - 1} />
                    )}
                    {step.weapons > 0 && <StepChip kind="weapons" count={step.weapons} />}
                  </span>
                </th>
                <td className="bg-surface-secondary px-3 py-1.5">
                  <ChanceBar chance={chance} />
                </td>
                <td className="rounded-r-[8px] bg-surface-secondary px-3 py-1.5 text-right">
                  <span className="inline-flex items-center gap-1.5">
                    {formatNumber(mean)}
                    <GameIcon
                      icon={fateIcon}
                      label={t.unit}
                      className="size-[18px] rounded-[6px]"
                    />
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
