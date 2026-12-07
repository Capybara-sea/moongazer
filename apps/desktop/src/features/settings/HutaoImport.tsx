// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { FolderInput } from "lucide-react"
import { useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { hutaoPlannerCatalog } from "@/domain/hutao"
import { ITEM_IDS } from "@/domain/wishes"
import { text } from "@/i18n"
import {
  cancelHutaoPreview,
  type HutaoFolder,
  type HutaoPreview,
  type HutaoResult,
  type HutaoSelection,
  importHutao,
  pickHutaoFolder,
  previewHutao,
  scanHutao,
} from "@/lib/backend/hutao"
import { formatNumber } from "@/lib/format"
import { useAccountStore, useUidLabel } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { afterPlannerSaves, usePlannerStore } from "@/stores/plannerStore"
import { useWishStore } from "@/stores/wishStore"
import { HutaoCloudRestore } from "./HutaoCloudRestore"
import { datasetDates, datasetName, HutaoBusy, HutaoDialog, hutaoError } from "./HutaoDialog"
import {
  ImportResults,
  type ProjectAccount,
  ProjectAccountPicker,
  projectUid,
} from "./HutaoImportParts"
import { ROW_BUTTON, Row } from "./parts"

const t = text.hutao

type Step =
  | { kind: "sources" }
  | { kind: "preview"; preview: HutaoPreview }
  | { kind: "result"; preview: HutaoPreview; results: HutaoResult[] }

export function HutaoImportRow() {
  const [step, setStep] = useState<Step | null>(null)
  // The last step stays rendered while the dialog fades out.
  const [shown, setShown] = useState<Step | null>(step)
  if (step && step !== shown) setShown(step)
  const view = step ?? shown
  const [folders, setFolders] = useState<HutaoFolder[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [projectAccounts, setProjectAccounts] = useState<Record<number, ProjectAccount>>({})
  const [busy, setBusy] = useState<"reading" | "importing" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const masked = useAppearanceStore(s => s.maskUid)
  const uidLabel = useUidLabel(masked)
  const accounts = useAccountStore(s => s.accounts)
  const wishUids = useWishStore(s => s.wishUids)
  const previewDatasets = view?.kind === "preview" ? view.preview.datasets : []
  const knownUids = new Set([
    ...accounts.map(account => account.uid),
    ...wishUids,
    ...previewDatasets.map(d => d.uid),
  ])
  const accountOptions = [...knownUids]
    .filter((uid): uid is number => uid !== null && projectUid(String(uid)) !== null)
    .map(uid => ({ value: String(uid), label: uidLabel(uid) }))
  const projectAccount = (id: number, uid: number | null): ProjectAccount =>
    projectAccounts[id] ?? {
      value: uid === null ? "" : String(uid),
      manual: accountOptions.length === 0,
    }
  const selected = previewDatasets.filter(d => picked.has(d.id))
  const selections: HutaoSelection[] = selected.flatMap(d => {
    const uid = d.kind === "cultivation" ? projectUid(projectAccount(d.id, d.uid).value) : null
    return d.kind === "cultivation" && uid === null ? [] : [{ id: d.id, projectUid: uid }]
  })
  const canImport = selections.length > 0 && selections.length === selected.length

  async function openPreview(path: string) {
    const preview = await previewHutao(path, ITEM_IDS, hutaoPlannerCatalog())
    setProjectAccounts({})
    setPicked(
      new Set(preview.datasets.filter(d => d.kind === "wishes" && d.records > 0).map(d => d.id)),
    )
    setStep({ kind: "preview", preview })
  }

  async function read(run: () => Promise<void>) {
    setBusy("reading")
    setError(null)
    try {
      await run()
    } catch (failed) {
      setError(hutaoError(failed))
    } finally {
      setBusy(null)
    }
  }

  function start() {
    setStep({ kind: "sources" })
    setFolders([])
    void useWishStore.getState().refreshUids()
    void read(async () => {
      const found = await scanHutao()
      setFolders(found)
      const only = found.length === 1 ? found[0] : undefined
      if (only?.hasDatabase) await openPreview(only.path)
    })
  }

  function chooseFolder() {
    void read(async () => {
      const path = await pickHutaoFolder()
      if (path !== null) await openPreview(path)
    })
  }

  function leave(back = false) {
    // Best effort: the next preview or login replaces the session anyway.
    if (step?.kind === "preview") void cancelHutaoPreview(step.preview.session).catch(() => {})
    setStep(back ? { kind: "sources" } : null)
    setError(null)
  }

  async function confirm(preview: HutaoPreview) {
    setBusy("importing")
    setError(null)
    try {
      const results = await afterPlannerSaves(() => importHutao(preview.session, selections))
      if (selections.some(item => item.projectUid !== null)) usePlannerStore.getState().invalidate()
      setStep({ kind: "result", preview, results })
      const wishes = useWishStore.getState()
      void wishes.refreshUids()
      if (
        wishes.uid !== null &&
        preview.datasets.some(d => d.kind === "wishes" && d.uid === wishes.uid && picked.has(d.id))
      ) {
        void wishes.load(wishes.uid, true)
      }
    } catch (failed) {
      setError(hutaoError(failed))
    } finally {
      setBusy(null)
    }
  }

  let title: string = t.sourceTitle
  if (view?.kind === "preview") title = t.preview
  if (view?.kind === "result") title = t.result

  return (
    <>
      <Row title={t.title} hint={t.hint}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className={ROW_BUTTON} onPress={start}>
            <FolderInput aria-hidden className="size-[15px]" />
            {t.start}
          </Button>
          <HutaoCloudRestore />
        </div>
      </Row>
      <HutaoDialog
        open={step !== null}
        title={title}
        busy={busy !== null}
        onClose={() => leave()}
        footer={
          <>
            {view?.kind === "preview" && (
              <Button variant="tertiary" isDisabled={busy !== null} onPress={() => leave(true)}>
                {t.back}
              </Button>
            )}
            <Button
              variant={view?.kind === "result" ? "secondary" : "tertiary"}
              isDisabled={busy !== null}
              onPress={() => leave()}
            >
              {view?.kind === "result" ? t.close : t.cancel}
            </Button>
            {view?.kind === "sources" && (
              <Button isDisabled={busy !== null} onPress={chooseFolder}>
                {t.pick}
              </Button>
            )}
            {view?.kind === "preview" && (
              <Button
                isDisabled={busy !== null || !canImport}
                onPress={() => void confirm(view.preview)}
              >
                {t.confirm}
              </Button>
            )}
          </>
        }
      >
        {busy !== null && <HutaoBusy label={busy === "importing" ? t.saving : t.loading} />}
        {error && (
          <p role="alert" className="text-(--err)">
            {error}
          </p>
        )}
        {view?.kind === "sources" && (
          <>
            {busy === null && !folders.some(f => f.hasDatabase) && (
              <p className="text-muted">{t.noSource}</p>
            )}
            {folders.map(folder => (
              <Button
                key={folder.path}
                variant="secondary"
                className="h-auto min-h-11 w-full justify-start px-3 py-2 font-normal text-foreground"
                isDisabled={busy !== null || !folder.hasDatabase}
                onPress={() => void read(() => openPreview(folder.path))}
              >
                <FolderInput aria-hidden className="size-4 flex-none" />
                <span className="min-w-0 text-left">
                  <span className="block">{folder.name}</span>
                  <span className="block break-all text-xs text-muted">{folder.path}</span>
                  {!folder.hasDatabase && <span className="block text-xs">{t.missing}</span>}
                </span>
              </Button>
            ))}
          </>
        )}
        {view?.kind === "preview" && (
          <>
            <p className="break-all text-xs text-muted">{view.preview.source}</p>
            {!view.preview.datasets.some(d => d.records > 0) && (
              <p className="text-muted">{t.empty}</p>
            )}
            <ul className="flex flex-col gap-2">
              {view.preview.datasets.map(dataset => {
                const count = dataset.kind === "cultivation" ? t.goals : t.records
                const label = `${datasetName(dataset, masked)} · ${count(formatNumber(dataset.records))}`
                const details = [
                  datasetDates(dataset),
                  dataset.skipped > 0 ? t.skipped(formatNumber(dataset.skipped)) : null,
                  dataset.unknownItems > 0
                    ? t.unknownItems(formatNumber(dataset.unknownItems))
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
                return (
                  <li key={dataset.id} className="min-w-0">
                    {dataset.records > 0 ? (
                      <CheckboxField
                        label={label}
                        checked={picked.has(dataset.id)}
                        onChange={checked => {
                          if (busy !== null) return
                          setPicked(previous => {
                            const next = new Set(previous)
                            if (checked) next.add(dataset.id)
                            else next.delete(dataset.id)
                            return next
                          })
                        }}
                      />
                    ) : (
                      <p className="px-2.5 py-1 text-muted">{label}</p>
                    )}
                    {details && <p className="px-2.5 pt-1 text-xs text-muted">{details}</p>}
                    {dataset.kind === "cultivation" && picked.has(dataset.id) && (
                      <ProjectAccountPicker
                        account={projectAccount(dataset.id, dataset.uid)}
                        options={accountOptions}
                        masked={masked}
                        disabled={busy !== null}
                        onChange={account =>
                          setProjectAccounts(previous => ({ ...previous, [dataset.id]: account }))
                        }
                      />
                    )}
                  </li>
                )
              })}
            </ul>
            {view.preview.diagnostics.map(d => (
              <p key={`${d.kind}-${d.unavailable}`} className="text-xs text-muted">
                {d.unavailable
                  ? t.unavailable(t.kinds[d.kind])
                  : `${t.kinds[d.kind]} · ${t.skipped(formatNumber(d.skipped))}`}
              </p>
            ))}
          </>
        )}
        {view?.kind === "result" && (
          <ImportResults
            preview={view.preview}
            results={view.results}
            masked={masked}
            onLeave={() => leave()}
          />
        )}
      </HutaoDialog>
    </>
  )
}
