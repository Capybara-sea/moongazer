// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button, toast } from "@heroui/react"
import { useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import type { Account } from "@/domain/account"
import type { Plan } from "@/domain/plan"
import { type ImportOptions, matchGoals, type PlanFile } from "@/domain/planFile"
import { text } from "@/i18n"

const t = text.planner.file
const NONE: ImportOptions = { overwrite: false, settings: false }

type Props = {
  /** The file to ask about; undefined closes the dialog. */
  file: PlanFile | undefined
  plan: Plan
  account: Account
  onClose: () => void
  onImport: (file: PlanFile, options: ImportOptions) => void
}

/** Says what a plan file would bring in, and asks how, before anything changes. */
export function ImportPlan({ file, plan, account, onClose, onImport }: Props) {
  const [options, setOptions] = useState(NONE)
  // The last one stays rendered while the dialog fades out, its counts as they were.
  const [shown, setShown] = useState(file)
  if (file && file !== shown) {
    setShown(file)
    setOptions(NONE)
  }
  const counts = useMemo(() => {
    const matches = file ? matchGoals(plan, account, file.goals) : []
    const known = matches.filter(match => match.planned !== undefined).length
    return { added: matches.length - known, known }
  }, [file, plan, account])
  const [last, setLast] = useState(counts)
  if (file && counts !== last) setLast(counts)
  const { added, known } = last
  const { overwrite, settings } = options
  const updated = overwrite ? known : 0
  return (
    <AlertDialog isOpen={file !== undefined} onOpenChange={open => open || onClose()}>
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[420px] max-w-full">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t.import}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-4 text-[13px]">
              <ul className="flex flex-col gap-1.5">
                <Count label={t.added} count={added} />
                <Count label={t.known} count={known} />
                <Count label={t.skipped} count={shown?.skipped ?? 0} detail={t.skippedDetail} />
              </ul>
              <div className="flex flex-col gap-2">
                {known > 0 && (
                  <CheckboxField
                    checked={overwrite}
                    label={t.overwrite}
                    onChange={on => setOptions({ ...options, overwrite: on })}
                  />
                )}
                {shown?.settings && (
                  <CheckboxField
                    checked={settings}
                    label={t.withSettings}
                    onChange={on => setOptions({ ...options, settings: on })}
                  />
                )}
              </div>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {text.planner.cancel}
              </Button>
              <Button
                variant="primary"
                isDisabled={added + updated === 0 && !settings}
                onPress={() => {
                  if (!file) return
                  onImport(file, options)
                  toast(t.imported(added, updated), { variant: "success" })
                }}
              >
                {t.confirm}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

type CountProps = { label: string; count: number; detail?: string }

/** A line of the preview; one with none of its kind is greyed, and its detail left out. */
function Count({ label, count, detail }: CountProps) {
  return (
    <li className={count === 0 ? "text-muted" : undefined}>
      <span className="flex justify-between gap-4">
        <span>{label}</span>
        <span className="tabular font-semibold">{count}</span>
      </span>
      {detail && count > 0 && <span className="text-[12px] text-muted">{detail}</span>}
    </li>
  )
}
