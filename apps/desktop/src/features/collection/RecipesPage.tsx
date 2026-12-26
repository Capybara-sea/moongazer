// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { BookOpen } from "lucide-react"
import { useEffect } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CheckboxField, TickBox } from "@/components/CheckboxField"
import { ClearFilters, EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { StatTile } from "@/components/StatTile"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { matchingRecipes, recipePlan, SPECIAL_RECIPES } from "@/domain/recipePlan"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { navigate } from "@/lib/route"
import { useCurrentAccount } from "@/stores/accountStore"
import { useRecipePlanStore } from "@/stores/recipePlanStore"
import { AccountNotices, PARTS, PageHead } from "./parts"
import { DishTable, IngredientTable } from "./RecipeTables"

const t = text.recipePlan

export function RecipesPage() {
  const { snapshot, account } = useCurrentAccount()
  const uid = snapshot?.uid ?? null
  const current = useRecipePlanStore(s => s.uid === uid)
  const status = useRecipePlanStore(s => s.status)
  const error = useRecipePlanStore(s => s.error)
  useEffect(() => {
    void useRecipePlanStore.getState().load(uid)
  }, [uid])
  const targets = useRecipePlanStore(s => s.targets)
  const preset = useRecipePlanStore(s => s.preset)
  const failure = current && error && (
    <Notice
      tone="err"
      title={status === "failed" ? text.planner.loadFailed : text.planner.saveFailed}
      detail={error}
      actions={
        <Button className="btn-s" variant="secondary" onPress={useRecipePlanStore.getState().retry}>
          {t.retry}
        </Button>
      }
    />
  )
  if (!current || status !== "ready") {
    return (
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
        <PageHead title={t.title} />
        {failure}
      </div>
    )
  }
  const owned = account?.characters.length ? new Set(account.characters.map(c => c.key)) : undefined
  const plan = recipePlan(targets, preset, account)
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <PageHead
        title={t.title}
        extra={
          <Button
            variant="ghost"
            className="btn-s"
            onPress={() => navigate("collection", PARTS.cooking)}
          >
            <BookOpen aria-hidden size={14} />
            {t.archive}
          </Button>
        }
      >
        <StatTile label={t.remaining} value={plan.remaining} />
        <StatTile label={t.cooks} value={plan.cooks} />
        <StatTile label={t.total} value={plan.total} />
        <StatTile label={t.short} value={plan.short ?? text.number.missing} />
      </PageHead>
      <AccountNotices />
      {failure}
      {plan.short === undefined && <Notice detail={t.noBag} />}
      <CharacterPicker owned={owned} />
      <DishTable plan={plan} owned={owned} />
      {targets.size > 0 && account && !account.collections?.recipeLevels && (
        <Notice detail={t.noRecipes} />
      )}
      {targets.size > 0 && <IngredientTable plan={plan} />}
    </div>
  )
}

function CharacterPicker({ owned }: { owned: Set<string> | undefined }) {
  const query = useRecipePlanStore(s => s.query)
  const ownedOnly = useRecipePlanStore(s => s.ownedOnly)
  const targets = useRecipePlanStore(s => s.targets)
  const { select, remove, clear, reset, setFilters } = useRecipePlanStore.getState()
  const shown = matchingRecipes(query, ownedOnly ? owned : undefined)
  return (
    <Panel>
      <CardHeader title={t.pick} lead={<Tag tone="accent">{t.selected(targets.size)}</Tag>}>
        <Button
          variant="secondary"
          className="btn-s"
          isDisabled={shown.every(r => targets.has(r.info.id))}
          onPress={() => select(shown.map(r => r.info.id))}
        >
          {t.selectAll}
        </Button>
        <Button variant="ghost" className="btn-s" isDisabled={!targets.size} onPress={clear}>
          {t.clear}
        </Button>
      </CardHeader>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox label={t.search} value={query} onChange={query => setFilters({ query })} />
        {owned && (
          <CheckboxField
            label={t.owned}
            checked={ownedOnly}
            onChange={ownedOnly => setFilters({ ownedOnly })}
          />
        )}
        <div className="ml-auto">
          <ShownCount
            shown={shown.length}
            total={SPECIAL_RECIPES.length}
            format={text.cookingPage.shown}
          />
        </div>
      </div>
      {shown.length === 0 ? (
        <EmptyLine action={<ClearFilters onPress={reset} />}>{text.cookingPage.noMatch}</EmptyLine>
      ) : (
        <div className="grid max-h-[216px] grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2 overflow-y-auto overscroll-y-contain p-1">
          {shown.map(({ info, character, dish, special }) => {
            const selected = targets.has(info.id)
            const absent = owned && !owned.has(special.character)
            return (
              <label
                key={info.id}
                className={cn(
                  "group glass-inset relative flex min-w-0 cursor-pointer select-none items-center gap-2 rounded-[12px] border p-2 text-[13px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-(--focus) motion-reduce:transition-none",
                  selected
                    ? "border-accent bg-(--accent-soft)"
                    : "border-transparent bg-surface-secondary hover:border-(--field-hover)",
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={selected}
                  aria-label={character.name}
                  onChange={() => (selected ? remove(info.id) : select([info.id]))}
                />
                <GameIcon
                  icon={character.icon}
                  label={character.name}
                  className={cn("size-9 rounded-full bg-default", absent && "opacity-40")}
                />
                <Tip
                  className="flex min-w-0 flex-1 flex-col"
                  content={
                    <span className="flex flex-col">
                      <span>{character.name}</span>
                      <span>{dish.name}</span>
                      <span>{info.name}</span>
                      {absent && <span>{text.cookingPage.specialFilters.notOwned}</span>}
                    </span>
                  }
                >
                  <span className="truncate font-medium">{character.name}</span>
                  <span className="truncate text-[12px] text-muted">{dish.name}</span>
                </Tip>
                <TickBox checked={selected} />
              </label>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
