// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronRight, Plus } from "lucide-react"
import { useMemo, useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine, EmptyState } from "@/components/EmptyState"
import { Fold } from "@/components/Fold"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { wielderKey } from "@/domain/builds"
import { buildsOf, type GearBuild, type GearData, goalOf, rangesOf, weightsOf } from "@/domain/gear"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useGearStore } from "@/stores/gearStore"
import { useGearViewStore } from "@/stores/gearViewStore"
import { BuildCard } from "./BuildCard"
import { Face } from "./Face"
import { useBuildGoals } from "./useBuildGoals"
import { tableOf } from "./values"
import { WeightsEditor } from "./WeightsEditor"

const t = text.gear.builds

type Props = { account: Account; gear: GearData }

/**
 * The builds characters are geared by: the characters on one side, and the builds of the one
 * picked on the other, where they are added, changed and removed. Under them, out of the way,
 * the character's stat weights.
 */
export function BuildsView({ account, gear }: Props) {
  const picked = useGearViewStore(s => s.character)
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const [advanced, setAdvanced] = useState(false)
  const { wearers } = useMemo(() => tableOf(account, gear), [account, gear])
  const shown = wearers.find(wearer => wearer.character.key === picked) ?? wearers[0]
  const sets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { setKey } of account.artifacts) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
    return counts
  }, [account])
  const goals = useBuildGoals(account, gear, shown?.character.key)
  if (!shown) return <EmptyState>{text.gear.noWearers}</EmptyState>
  const { key } = shown.character
  const needle = query.trim().toLowerCase()
  const listed = wearers.filter(wearer => wearer.name.toLowerCase().includes(needle))
  const builds = buildsOf(gear, key)
  const own = Object.hasOwn(gear.builds, key)
  const worn = account.artifacts.filter(artifact => artifact.location === wielderKey(key))
  const { change } = useGearStore.getState()
  /** Changes the character's builds; its first change makes the default ones the player's own. */
  const edit = (next: (list: GearBuild[]) => GearBuild[]) =>
    change(data => ({ ...data, builds: { ...data.builds, [key]: next([...buildsOf(data, key)]) } }))
  const add = () => {
    const id = crypto.randomUUID()
    edit(list => [
      ...list,
      { id, name: "", sets: [], mains: { sands: [], goblet: [], circlet: [] } },
    ])
    setEditing(id)
  }
  const restore = () =>
    change(data => {
      const { [key]: _, ...rest } = data.builds
      return { ...data, builds: rest }
    })
  return (
    <>
      <p className="text-[12px] text-muted">{t.line}</p>
      <div className="grid items-start gap-4 min-[900px]:grid-cols-[250px_minmax(0,1fr)]">
        <Panel className="gap-2 px-3 py-3 min-[900px]:sticky min-[900px]:top-4">
          <SearchBox value={query} label={t.search} onChange={setQuery} className="w-auto" />
          {listed.length === 0 ? (
            <EmptyLine>{t.noCharacter}</EmptyLine>
          ) : (
            <ul
              aria-label={t.characters}
              className="flex max-h-[240px] flex-col overflow-y-auto min-[900px]:max-h-[calc(100vh-290px)]"
            >
              {listed.map(wearer => {
                const each = wearer.character.key
                const custom = Object.hasOwn(gear.builds, each) || weightsOf(gear, each)
                return (
                  <li key={each}>
                    <button
                      type="button"
                      aria-current={each === key || undefined}
                      onClick={() => {
                        useGearViewStore.getState().showBuilds(each)
                        setEditing(null)
                      }}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2 py-1.5 text-left transition-colors duration-150 hover:bg-default focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
                        each === key && "bg-(--accent-soft) hover:bg-(--accent-soft)",
                      )}
                    >
                      <Face characterKey={each} className="size-8 text-[12px]" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <Tip whenCut content={wearer.name} className="truncate text-[13px]">
                          {wearer.name}
                        </Tip>
                        <span className="truncate text-[11px] text-muted">
                          {t.count(buildsOf(gear, each).length)}
                        </span>
                      </span>
                      {custom && <Tag tone="accent">{t.custom}</Tag>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel>
            <CardHeader
              title={shown.name}
              lead={<Face characterKey={key} className="order-first size-8 text-[12px]" />}
            >
              {own && (
                <Button variant="tertiary" onPress={restore} className="btn-s">
                  {t.restore}
                </Button>
              )}
              <Button variant="tertiary" onPress={add} className="btn-s">
                <Plus aria-hidden size={14} />
                {t.add}
              </Button>
            </CardHeader>
            {builds.length === 0 ? (
              <EmptyLine className="px-0">{t.none}</EmptyLine>
            ) : (
              <ul className="flex flex-col">
                {builds.map((build, index) => (
                  <li key={build.id} className="border-(--separator) border-t first:border-t-0">
                    <BuildCard
                      build={build}
                      isDefault={index === 0}
                      owned={sets}
                      worn={worn}
                      goals={goals}
                      characterKey={key}
                      limits={rangesOf(goalOf(key, build))}
                      editing={editing === build.id}
                      onEdit={on => setEditing(on ? build.id : null)}
                      onChange={next =>
                        edit(list => list.map(each => (each.id === build.id ? next : each)))
                      }
                      onDelete={() => edit(list => list.filter(each => each.id !== build.id))}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel className="gap-0 py-2">
            <button
              type="button"
              aria-expanded={advanced}
              aria-controls="gear-advanced"
              onClick={() => setAdvanced(!advanced)}
              className="-mx-2 flex h-9 cursor-pointer items-center gap-1.5 rounded-[8px] px-2 text-left text-[13px] text-muted transition-colors duration-150 hover:bg-default hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none"
            >
              <ChevronRight
                aria-hidden
                className={cn("mg-fold-arrow size-3.5 flex-none", advanced && "rotate-90")}
              />
              {t.advanced}
              {weightsOf(gear, key) && <Tag tone="accent">{t.customWeights}</Tag>}
            </button>
            <Fold open={advanced} id="gear-advanced" className="flex flex-col gap-3 pt-2 pb-2">
              <WeightsEditor account={account} gear={gear} character={shown.character} />
            </Fold>
          </Panel>
        </div>
      </div>
    </>
  )
}
