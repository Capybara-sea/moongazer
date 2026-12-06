// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Fragment, useMemo } from "react"
import { Bar } from "@/components/Bar"
import { CheckboxField } from "@/components/CheckboxField"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone, RarityChip } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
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
  const view = useMemo(() => (account ? cookingView(account) : undefined), [account])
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
      {view && <p className="text-[12px] text-muted leading-[1.6]">{t.footnote}</p>}
    </div>
  )
}

function Stats({ view }: { view: CookingView }) {
  const total = RECIPES.length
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
  const specials = useCookingListStore(s => s.specials)
  const query = useCookingListStore(s => s.query)
  const { setType, setFilter, setSpecials, setQuery } = useCookingListStore.getState()
  const chips = [null, ...RECIPE_TYPES]
  const shown = listedRecipes(view, type, filter, query, specials).length
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.typesLabel} className="flex flex-wrap gap-1.5">
        {chips.map(chip => {
          const rows = view.rows.filter(r => chip === null || r.info.type === chip)
          const done = rows.filter(r => r.status !== "unlearned").length
          return (
            <FilterChip key={chip ?? "all"} pressed={type === chip} onPress={() => setType(chip)}>
              {chip === null ? t.allTypes : t.types[chip]}
              <span
                className={cn(
                  "font-normal text-[12px] tabular",
                  type === chip
                    ? "text-accent-foreground/92"
                    : done === rows.length
                      ? "text-(--ok)"
                      : "text-muted",
                )}
              >
                {formatNumber(done)}/{formatNumber(rows.length)}
              </span>
            </FilterChip>
          )
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.filterLabel}
          value={filter}
          options={FILTERS.map(value => ({ value, label: t.filters[value] }))}
          onPick={setFilter}
        />
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <CheckboxField checked={specials} label={t.showSpecials} onChange={setSpecials} />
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
  const specials = useCookingListStore(s => s.specials)
  const query = useCookingListStore(s => s.query)
  const rows = listedRecipes(view, type, filter, query, specials)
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
              <th className="px-2.5 py-1.5 font-normal">{t.columns.source}</th>
              <th className="px-2.5 py-1.5 text-right font-normal">{t.columns.status}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <Fragment key={row.info.id}>
                <tr
                  className={cn(
                    "border-border border-t",
                    row.status === "mastered" && "text-muted",
                  )}
                >
                  <td className="px-2.5 py-1.5">
                    <Name info={row.info} />
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-1.5">{t.types[row.info.type]}</td>
                  <td className="px-2.5 py-1.5">
                    <Proficiency row={row} />
                  </td>
                  <td className="px-2.5 py-1.5 text-muted">{sourceText(row.info)}</td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-2.5 py-1.5 text-right",
                      STATUS_TONES[row.status],
                    )}
                  >
                    {t.status[row.status]}
                  </td>
                </tr>
                {specials && row.info.special && (
                  <SpecialRow row={row} special={row.info.special} />
                )}
              </Fragment>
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

type SpecialProps = { row: RecipeRow; special: NonNullable<RecipeInfo["special"]> }

/**
 * The dish's special dish, a full row of its own under it, told apart by its tag: the dish,
 * faded until the archive has it, who makes it and whether the archive has it.
 */
function SpecialRow({ row, special }: SpecialProps) {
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
    <tr className={cn("border-border border-t", row.specialHad && "text-muted")}>
      <td className="px-2.5 py-1.5">
        <span className="flex min-w-[180px] items-center gap-2.5">
          <GameIcon
            icon={dish.icon}
            label={dish.name}
            className={cn(
              "size-8 rounded-[7px] text-[13px]",
              iconTone(row.info.rarity),
              row.specialHad === false && "opacity-40",
            )}
          />
          <span className={cn("font-medium", row.specialHad === false && "text-muted")}>
            {dish.name}
          </span>
          <span className="flex-none rounded-[6px] border border-border px-1.5 py-px text-[11px] text-muted">
            {t.special}
          </span>
        </span>
      </td>
      <td className="whitespace-nowrap px-2.5 py-1.5">{t.types[row.info.type]}</td>
      <td className="px-2.5 py-1.5 text-muted">{text.number.missing}</td>
      <td className="px-2.5 py-1.5 text-muted">{t.specialHow(character.name)}</td>
      <td className={cn("whitespace-nowrap px-2.5 py-1.5 text-right", tone)}>{status}</td>
    </tr>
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
