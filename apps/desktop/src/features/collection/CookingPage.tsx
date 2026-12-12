// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { ChevronDown } from "lucide-react"
import { useMemo } from "react"
import { Bar } from "@/components/Bar"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone, RarityChip } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
import { Switch } from "@/components/Switch"
import { Tip } from "@/components/Tip"
import {
  type CookingView,
  cookingView,
  listedRecipes,
  RECIPE_TYPES,
  RECIPES,
  type RecipeInfo,
  type RecipeRow,
  type RecipeStatus,
  SPECIAL_DISHES,
} from "@/domain/cooking"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { type RecipeFilter, useCookingListStore } from "@/stores/cookingListStore"
import { AccountNotices, BackLink } from "./parts"

const t = text.cookingPage
const FILTERS: RecipeFilter[] = ["all", "unlearned", "learning", "mastered"]

/** The recipes: which are learned, how far each is cooked and whose special dishes are had. */
export function CookingPage() {
  const { snapshot, account } = useCurrentAccount()
  const shown = useCookingListStore(s => s.shown)
  const view = useMemo(() => (account ? cookingView(account, shown) : undefined), [account, shown])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <div className="flex flex-col gap-0.5">
        <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
        {snapshot && (
          <span className="text-[12px] text-muted tabular">
            {[
              t.summary(RECIPES.length, SPECIAL_DISHES),
              text.characters.snapshotAt(formatDateTime(snapshot.takenAt)),
            ].join(" · ")}
          </span>
        )}
      </div>
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && <Stats view={view} />}
      {view && <Toolbar view={view} />}
      {view && <Table view={view} />}
    </div>
  )
}

function Stats({ view }: { view: CookingView }) {
  const total = view.rows.length
  return (
    <Panel
      aria-label={t.stats}
      className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4 p-4"
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] text-muted">{t.learned}</span>
        <span className="font-semibold text-[20px] tabular">
          <RollingNumber value={view.learned} />{" "}
          <span className="font-normal text-[14px] text-muted">/ {formatNumber(total)}</span>
        </span>
        <Bar value={total > 0 ? view.learned / total : 0} className="h-1.5" />
      </div>
      <Count label={t.mastered} value={formatNumber(view.mastered)} line={t.masteredLine} />
      <Count label={t.unlearned} value={formatNumber(total - view.learned)} />
      <Count
        label={t.specials}
        value={
          view.specialsHad === undefined
            ? t.specialsNotRead
            : `${formatNumber(view.specialsHad)} / ${formatNumber(SPECIAL_DISHES)}`
        }
        line={t.specialsLine}
      />
    </Panel>
  )
}

function Count({ label, value, line }: { label: string; value: string; line?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="font-semibold text-[20px] tabular">
        <RollingNumber text={value} />
      </span>
      {line && <span className="text-[12px] text-muted">{line}</span>}
    </div>
  )
}

function Toolbar({ view }: { view: CookingView }) {
  const type = useCookingListStore(s => s.type)
  const filter = useCookingListStore(s => s.filter)
  const query = useCookingListStore(s => s.query)
  const { setType, setFilter, setQuery } = useCookingListStore.getState()
  const chips = [null, ...RECIPE_TYPES]
  const shown = listedRecipes(view, type, filter, query).length
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.typesLabel} className="flex flex-wrap gap-1.5">
        {chips.map(chip => (
          <FilterChip key={chip ?? "all"} pressed={type === chip} onPress={() => setType(chip)}>
            {chip === null ? t.allTypes : t.types[chip]}
          </FilterChip>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.filterLabel}
          value={filter}
          options={FILTERS.map(value => ({ value, label: t.filters[value] }))}
          onPick={setFilter}
        />
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <ShownMenu hidden={view.hidden} />
        <ShownCount shown={shown} total={view.rows.length} format={t.shown} />
      </div>
    </div>
  )
}

const STATUS_TONES: Record<RecipeStatus, string> = {
  mastered: "text-(--ok)",
  learning: "",
  unlearned: "text-muted",
}

function Table({ view }: { view: CookingView }) {
  const type = useCookingListStore(s => s.type)
  const filter = useCookingListStore(s => s.filter)
  const query = useCookingListStore(s => s.query)
  const rows = listedRecipes(view, type, filter, query)
  return (
    <Panel className="p-2">
      {rows.length === 0 ? (
        <EmptyLine action={<ClearFilters onPress={useCookingListStore.getState().reset} />}>
          {t.noMatch}
        </EmptyLine>
      ) : (
        <table className="w-full text-[13px]">
          <thead className="text-left text-[12px] text-muted">
            <tr>
              <th className="px-2.5 py-1.5 font-normal">{t.columns.recipe}</th>
              <th className="px-2.5 py-1.5 font-normal">{t.columns.type}</th>
              <th className="px-2.5 py-1.5 font-normal">{t.columns.proficiency}</th>
              <th className="px-2.5 py-1.5 font-normal">{t.columns.special}</th>
              <th className="px-2.5 py-1.5 font-normal">{t.columns.source}</th>
              <th className="px-2.5 py-1.5 text-right font-normal">{t.columns.status}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr
                key={row.info.id}
                className={cn("border-border border-t", row.status === "mastered" && "text-muted")}
              >
                <td className="px-2.5 py-1.5">
                  <Name info={row.info} />
                </td>
                <td className="whitespace-nowrap px-2.5 py-1.5">{t.types[row.info.type]}</td>
                <td className="px-2.5 py-1.5">
                  <Proficiency row={row} />
                </td>
                <td className="px-2.5 py-1.5">
                  <Special row={row} />
                </td>
                {/* Takes the width left; a longer text is cut, whole in its tip. */}
                <td className="w-full max-w-0 px-2.5 py-1.5 text-muted">
                  <Tip content={sourceText(row.info)} className="block truncate">
                    {sourceText(row.info)}
                  </Tip>
                </td>
                <td
                  className={cn(
                    "whitespace-nowrap px-2.5 py-1.5 text-right",
                    STATUS_TONES[row.status],
                  )}
                >
                  {t.status[row.status]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

/** The dish's icon, name and stars; its tip gives the effect and the ingredients. */
function Name({ info }: { info: RecipeInfo }) {
  return (
    <Tip
      content={<RecipeTip info={info} />}
      bubbleClassName="flex w-[320px] flex-col gap-2"
      className="flex min-w-[180px] items-center gap-2.5"
    >
      <GameIcon
        icon={info.icon}
        label={info.name}
        className={cn("size-8 rounded-[7px] text-[13px]", iconTone(info.rarity))}
      />
      <span className="font-medium">{info.name}</span>
      <RarityChip rarity={info.rarity} />
    </Tip>
  )
}

function RecipeTip({ info }: { info: RecipeInfo }) {
  return (
    <>
      <span className="font-semibold">{info.name}</span>
      {info.effect && <span className="whitespace-pre-line">{info.effect}</span>}
      <span className="text-[12px] text-muted">{t.ingredients}</span>
      <span className="flex flex-wrap gap-x-3 gap-y-1.5">
        {info.ingredients.map(({ key, count }) => {
          const { name, icon } = lookup("materials", key)
          return (
            <span key={key} className="flex items-center gap-1.5 tabular">
              <GameIcon icon={icon} label={name} className="size-6 rounded-[5px] text-[11px]" />
              {t.ingredient(name, count)}
            </span>
          )
        })}
      </span>
      <span className="text-[12px] text-muted">{t.autoCook(info.most)}</span>
    </>
  )
}

function Proficiency({ row }: { row: RecipeRow }) {
  if (row.level === undefined) return <span className="text-muted">{text.number.missing}</span>
  return (
    <span className="flex min-w-[96px] items-center gap-2 tabular">
      <Bar value={row.level / row.info.most} className="h-1.5 w-12 flex-none" />
      {t.level(row.level, row.info.most)}
    </span>
  )
}

/**
 * The character who makes the dish's special dish, then that dish, in their own column: the
 * character faded until the account has them, the dish until the archive has it; its tip says
 * whether the archive has the dish.
 */
function Special({ row }: { row: RecipeRow }) {
  const special = row.info.special
  if (!special) return <span className="text-muted">{text.number.missing}</span>
  const dish = lookup("materials", special.dish)
  const character = lookup("characters", special.character)
  const [status, tone] =
    row.specialHad === undefined
      ? [t.specialStatus.notRead, "text-muted"]
      : row.specialHad
        ? [t.specialStatus.had, "text-(--ok)"]
        : row.specialOwned
          ? [t.specialStatus.notHad, "text-muted"]
          : [t.specialStatus.notOwned, "text-muted"]
  return (
    <Tip
      content={
        <>
          <span className="font-semibold">{dish.name}</span>
          <span>{t.specialHow(character.name)}</span>
          <span className={tone}>{status}</span>
        </>
      }
      bubbleClassName="flex flex-col gap-1"
      className="flex min-w-[170px] items-center gap-2"
    >
      <GameIcon
        icon={character.icon}
        label={character.name}
        className={cn(
          "size-6 flex-none rounded-full bg-surface-secondary text-[11px]",
          row.specialOwned === false && "opacity-40",
        )}
      />
      <GameIcon
        icon={dish.icon}
        label={dish.name}
        className={cn(
          "size-7 flex-none rounded-[6px] text-[12px]",
          iconTone(row.info.rarity),
          !row.specialHad && "opacity-40",
        )}
      />
      <span className={cn(row.specialHad ? "text-(--ok)" : "text-muted")}>{dish.name}</span>
    </Tip>
  )
}

/** Whether recipes the account can no longer learn are listed and counted. */
function ShownMenu({ hidden }: { hidden: number }) {
  const shown = useCookingListStore(s => s.shown)
  const { setShown } = useCookingListStore.getState()
  const rows: { key: keyof typeof shown; name: string; hint: string }[] = [
    { key: "ended", name: t.shownEnded, hint: t.shownEndedHint },
    { key: "otherServer", name: t.shownOtherServer, hint: t.shownOtherServerHint },
  ]
  return (
    <Popover>
      <Button
        variant="secondary"
        className="btn-s h-[30px] min-w-0 gap-1 px-3 font-normal text-[13px]"
      >
        {hidden > 0 ? t.shownHidden(hidden) : t.shownMenu}
        <ChevronDown aria-hidden size={14} className="text-muted" />
      </Button>
      <Popover.Content placement="bottom end" offset={6} className="pop w-[320px]">
        <Popover.Dialog
          aria-label={t.shownMenu}
          className="pop-pad gap-0 p-4 text-[13px] outline-none"
        >
          <h3 className="font-semibold">{t.shownMenu}</h3>
          <p className="mt-0.5 mb-2 text-[12px] text-muted">{t.shownLine}</p>
          {rows.map(row => (
            <div key={row.key} className="flex items-center justify-between gap-3 py-1.5">
              <span className="flex min-w-0 flex-col">
                <span>{row.name}</span>
                <span className="text-[12px] text-muted">{row.hint}</span>
              </span>
              <Switch
                checked={shown[row.key]}
                label={row.name}
                onChange={on => setShown({ ...shown, [row.key]: on })}
              />
            </div>
          ))}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

function sourceText(info: RecipeInfo): string {
  const parts = [
    ...(info.starter ? [t.source.starter] : []),
    ...info.sources.map(s => {
      if (s.kind === "reputation") return t.source.reputation(s.city, s.level)
      if (s.kind === "quest") return t.source.quest(t.questTypes[s.type], s.quest)
      return s.text
    }),
  ]
  return parts.length > 0 ? parts.join(t.source.separator) : text.number.missing
}
