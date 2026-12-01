// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { FolderInput, LoaderCircle } from "lucide-react"
import { useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { LabeledSelect } from "@/components/LabeledSelect"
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
import { navigate } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { afterPlannerSaves, usePlannerStore } from "@/stores/plannerStore"
import { useWishStore } from "@/stores/wishStore"
import { HutaoCloudRestore } from "./HutaoCloudRestore"
import { datasetDates, datasetName, HutaoDialog, hutaoError, hutaoUidLabel } from "./HutaoDialog"
import { ROW_BUTTON, Row } from "./parts"

const t = text.hutao

type Step =
  | { kind: "sources" }
  | { kind: "preview"; preview: HutaoPreview }
  | { kind: "result"; preview: HutaoPreview; results: HutaoResult[] }

type ProjectAccount = { value: string; manual: boolean }

function projectUid(value: string): number | null {
  const uid = value.trim()
  return /^[1-9][0-9]{8,9}$/.test(uid) ? Number(uid) : null
}

export function HutaoImportRow() {
  const [step, setStep] = useState<Step | null>(null)
  const [folders, setFolders] = useState<HutaoFolder[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [projectAccounts, setProjectAccounts] = useState<Record<number, ProjectAccount>>({})
  const [busy, setBusy] = useState<"reading" | "importing" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const masked = useAppearanceStore(s => s.maskUid)
  const accounts = useAccountStore(s => s.accounts)
  const names = useAccountStore(s => s.names)
  const wishUids = useWishStore(s => s.wishUids)
  const previewDatasets = step?.kind === "preview" ? step.preview.datasets : []
  const knownUids = new Set([
    ...accounts.map(account => account.uid),
    ...wishUids,
    ...previewDatasets.map(d => d.uid),
  ])
  const accountOptions = [...knownUids]
    .filter((uid): uid is number => uid !== null && projectUid(String(uid)) !== null)
    .map((uid, index) => {
      const account = accounts.find(account => account.uid === uid)
      const name =
        (account && names[account.token]) || (masked ? text.accounts.unnamed(index + 1) : "")
      const label = hutaoUidLabel(uid, masked)
      return { value: String(uid), label: name ? `${name} · ${label}` : label }
    })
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
    const preview = await previewHutao(path)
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
    void useWishStore
      .getState()
      .refreshUids()
      .catch(() => {})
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
      void wishes.refreshUids().catch(() => {})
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
  if (step?.kind === "preview") title = t.preview
  if (step?.kind === "result") title = t.result

  return (
    <>
      <Row title={t.title} hint={t.hint}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" className={ROW_BUTTON} onPress={start}>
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
            {step?.kind === "preview" && (
              <Button variant="tertiary" isDisabled={busy !== null} onPress={() => leave(true)}>
                {t.back}
              </Button>
            )}
            <Button variant="secondary" isDisabled={busy !== null} onPress={() => leave()}>
              {step?.kind === "result" ? t.close : t.cancel}
            </Button>
            {step?.kind === "sources" && (
              <Button isDisabled={busy !== null} onPress={chooseFolder}>
                {t.pick}
              </Button>
            )}
            {step?.kind === "preview" && (
              <Button
                isDisabled={busy !== null || !canImport}
                onPress={() => void confirm(step.preview)}
              >
                {t.confirm}
              </Button>
            )}
          </>
        }
      >
        {busy !== null && (
          <p role="status" className="flex items-center gap-2 text-muted">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            {busy === "importing" ? t.saving : t.loading}
          </p>
        )}
        {error && (
          <p role="alert" className="text-(--err)">
            {error}
          </p>
        )}
        {step?.kind === "sources" && (
          <>
            {busy === null && !folders.some(f => f.hasDatabase) && <p>{t.noSource}</p>}
            {folders.map(folder => (
              <Button
                key={folder.path}
                variant="secondary"
                className="h-auto min-h-11 justify-start px-3 py-2"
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
        {step?.kind === "preview" && (
          <>
            <p className="break-all text-xs text-muted">{step.preview.source}</p>
            {!step.preview.datasets.some(d => d.records > 0) && <p>{t.empty}</p>}
            <ul className="flex flex-col gap-2">
              {step.preview.datasets.map(dataset => {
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
                        originalUid={dataset.uid}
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
            {step.preview.diagnostics.map(d => (
              <p key={`${d.kind}-${d.unavailable}`} className="text-xs text-muted">
                {d.unavailable
                  ? t.unavailable(t.kinds[d.kind])
                  : `${t.kinds[d.kind]} · ${t.skipped(formatNumber(d.skipped))}`}
              </p>
            ))}
          </>
        )}
        {step?.kind === "result" && (
          <ul className="flex flex-col gap-2" aria-live="polite">
            {step.results.map(result => {
              const dataset = step.preview.datasets.find(d => d.id === result.id)
              if (!dataset) return null
              const uid = dataset.kind === "wishes" ? dataset.uid : null
              return (
                <li
                  key={result.id}
                  className="flex items-center justify-between gap-3 border-(--separator) border-b pb-2"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium">
                      {datasetName({ ...dataset, uid: result.uid }, masked)}
                    </span>
                    <span className="text-xs text-muted">
                      {t.resultLine(
                        formatNumber(result.added),
                        formatNumber(result.known),
                        formatNumber(result.skipped),
                      )}
                    </span>
                  </span>
                  {uid !== null && (
                    <Button
                      variant="secondary"
                      onPress={() => {
                        useWishStore.getState().pickUid(uid)
                        leave()
                        navigate("wishes")
                      }}
                    >
                      {t.viewWishes}
                    </Button>
                  )}
                  {dataset.kind === "cultivation" && (
                    <Button
                      variant="secondary"
                      onPress={() => {
                        usePlannerStore.getState().pickUid(result.uid)
                        leave()
                        navigate("planner")
                      }}
                    >
                      {t.viewPlanner}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </HutaoDialog>
    </>
  )
}

function ProjectAccountPicker({
  account,
  options,
  originalUid,
  masked,
  disabled,
  onChange,
}: {
  account: ProjectAccount
  options: { value: string; label: string }[]
  originalUid: number | null
  masked: boolean
  disabled: boolean
  onChange: (account: ProjectAccount) => void
}) {
  const uid = projectUid(account.value)
  return (
    <div className="flex flex-col items-start gap-1.5 px-2.5 pt-1.5">
      {options.length > 0 && (
        <LabeledSelect
          label={t.projectAccount}
          value={account.manual ? "manual" : account.value || "none"}
          options={[
            { value: "none", label: t.chooseProjectUid },
            ...options,
            { value: "manual", label: t.enterProjectUid },
          ]}
          onChange={choice =>
            onChange({
              value: choice === "manual" || choice === "none" ? "" : choice,
              manual: choice === "manual",
            })
          }
          isDisabled={disabled}
        />
      )}
      {(account.manual || options.length === 0) && (
        <label className="flex flex-col gap-1 text-xs">
          <span>{t.enterProjectUid}</span>
          <input
            type={masked ? "password" : "text"}
            inputMode="numeric"
            autoComplete="off"
            disabled={disabled}
            aria-invalid={account.value !== "" && uid === null}
            value={account.value}
            onChange={event => onChange({ manual: true, value: event.currentTarget.value })}
            className="h-9 rounded-[9px] border border-border bg-(--field-background) px-2.5"
          />
          {uid === null && <span className="text-muted">{t.uidFormat}</span>}
        </label>
      )}
      {originalUid !== null && uid !== null && uid !== originalUid && (
        <p className="text-xs text-muted">{t.changeProjectUid}</p>
      )}
    </div>
  )
}
