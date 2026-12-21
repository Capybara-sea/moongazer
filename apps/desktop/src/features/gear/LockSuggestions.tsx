// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { useMemo, useState } from "react"
import { ArtifactScore } from "@/components/ArtifactScore"
import { TickBox } from "@/components/CheckboxField"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Tip } from "@/components/Tip"
import { GRADE_NAMES, gradeOf } from "@/domain/artifactMark"
import { statName } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { bagOrder, lockable } from "@/domain/ingame"
import { text } from "@/i18n"
import { useGearViewStore } from "@/stores/gearViewStore"
import { useIngameStore } from "@/stores/ingameStore"
import { PieceIcon } from "./Face"
import { type RankedRow, rankedRows, type ValueTable } from "./values"

const t = text.ingame.suggest
/** The grades a keeper may need, from the highest down; D is the lowest there is. */
const THRESHOLDS = GRADE_NAMES.filter(grade => grade !== "D")

type Suggested = { ranked: RankedRow; guid: string }

/**
 * Which 5-star pieces to lock or unlock, by their value to the characters counted: at or above
 * the grade asked for they are kept, below it they may go. Equipped and starred pieces are never
 * suggested for unlocking.
 */
export function suggestLocks(rows: readonly RankedRow[], threshold: string) {
  const bar = GRADE_NAMES.indexOf(threshold)
  const lock: Suggested[] = []
  const unlock: Suggested[] = []
  for (const ranked of rows) {
    const artifact: Artifact = ranked.row.artifact
    if (!lockable(artifact)) continue
    const keep = GRADE_NAMES.indexOf(gradeOf(ranked.value)) <= bar
    if (keep && !artifact.lock) lock.push({ ranked, guid: artifact.guid })
    if (!keep && artifact.lock && artifact.location === "" && !artifact.astralMark)
      unlock.push({ ranked, guid: artifact.guid })
  }
  return { lock, unlock }
}

type Props = { table: ValueTable; uid: number; onClose: () => void }

/** The suggestions, each ticked until the user unticks it, and the buttons that act on them. */
export function LockSuggestions({ table, uid, onClose }: Props) {
  const valuedFor = useGearViewStore(s => s.valuedFor)
  const [threshold, setThreshold] = useState("S")
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const { lock, unlock } = useMemo(() => {
    const rows = rankedRows(table, {
      slot: null,
      set: null,
      equip: "all",
      main: null,
      levels: "all",
      valuedFor,
    })
    return suggestLocks(rows, threshold)
  }, [table, valuedFor, threshold])
  const toLock = lock.filter(({ guid }) => !left.has(guid))
  const toUnlock = unlock.filter(({ guid }) => !left.has(guid))
  const toggle = (guid: string) => {
    const next = new Set(left)
    if (!next.delete(guid)) next.add(guid)
    setLeft(next)
  }
  const act = (locking: boolean) => {
    const picked = locking ? toLock : toUnlock
    onClose()
    useIngameStore.getState().ask({
      uid,
      lock: locking,
      order: bagOrder(table.rows.map(row => row.artifact)),
      total: table.rows.length,
      targets: picked.map(({ guid }) => ({ guid, lock: locking })),
    })
  }
  return (
    <AlertDialog
      isOpen
      onOpenChange={next => {
        if (!next) onClose()
      }}
    >
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container size="lg">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>{t.title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-3 text-[13px]">
              <p className="text-muted">{t.line}</p>
              <LabeledSelect
                label={t.threshold}
                value={threshold}
                options={THRESHOLDS.map(grade => ({ value: grade, label: t.atLeast(grade) }))}
                onChange={setThreshold}
              />
              <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto pr-1">
                <Group
                  title={t.lockHead(toLock.length, lock.length)}
                  items={lock}
                  left={left}
                  onToggle={toggle}
                />
                <Group
                  title={t.unlockHead(toUnlock.length, unlock.length)}
                  items={unlock}
                  left={left}
                  onToggle={toggle}
                />
              </div>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" onPress={onClose}>
                {t.close}
              </Button>
              <Button
                variant="outline"
                isDisabled={toUnlock.length === 0}
                onPress={() => act(false)}
              >
                {t.unlock(toUnlock.length)}
              </Button>
              <Button variant="primary" isDisabled={toLock.length === 0} onPress={() => act(true)}>
                {t.lock(toLock.length)}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

type GroupProps = {
  title: string
  items: readonly Suggested[]
  left: ReadonlySet<string>
  onToggle: (guid: string) => void
}

function Group({ title, items, left, onToggle }: GroupProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className="font-semibold text-[13px]">{title}</h3>
      {items.length === 0 ? (
        <span className="text-muted">{t.none}</span>
      ) : (
        items.map(({ ranked, guid }) => {
          const { artifact, setName } = ranked.row
          const ticked = !left.has(guid)
          return (
            <label
              key={guid}
              className="group flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1 hover:bg-surface-secondary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-(--focus)"
            >
              <input
                type="checkbox"
                checked={ticked}
                onChange={() => onToggle(guid)}
                className="sr-only"
              />
              <TickBox checked={ticked} />
              <PieceIcon artifact={artifact} className="size-8 text-[13px]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <Tip whenCut content={setName} className="truncate">
                  {setName}
                </Tip>
                <span className="truncate text-[12px] text-muted">
                  {text.game.slots[artifact.slotKey]} · {statName(artifact.mainStatKey)} ·{" "}
                  {text.artifacts.level(artifact.level)}
                </span>
              </span>
              <ArtifactScore score={ranked.value} className="text-[14px]" />
            </label>
          )
        })
      )}
    </section>
  )
}
