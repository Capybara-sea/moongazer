// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { RefreshCw } from "lucide-react"
import { useEffect, useState } from "react"
import { AnimatedLogo } from "@/components/brand/AnimatedLogo"
import { StatusDot } from "@/components/StatusDot"
import { ImportButton } from "@/features/overview/ImportButton"
import {
  AutoStartRow,
  CloseWindowRow,
  GrantRow,
  IconPrefetchRow,
  LanguageRow,
  NotifyRow,
  WishAutoReadRow,
} from "@/features/settings/rows"
import { UpdateRouteRow } from "@/features/settings/updateRows"
import { useSyncSide } from "@/features/sync/SyncCard"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useCaptureStore } from "@/stores/captureStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { useWelcomeStore, welcomeSeen } from "@/stores/welcomeStore"

const t = text.welcome
const STEPS = [Welcome, General, Sync, Wishes, Done]

/**
 * On the first run, once the snapshot list is read and empty, a few steps
 * through the settings that matter first; About opens it again. Each setting
 * takes effect as it changes, the settings page's own rows (the update
 * source's is the About page's), so skipping keeps
 * the defaults. Skip, Esc and the last step's button all count as seen.
 */
export function WelcomeGuide() {
  const open = useWelcomeStore(s => s.open)
  const snapshots = useSnapshotStore(s => s.snapshots)
  const [step, setStep] = useState(0)
  const [forward, setForward] = useState(true)
  useEffect(() => {
    if (snapshots?.length === 0 && !welcomeSeen()) useWelcomeStore.getState().show()
  }, [snapshots])
  useEffect(() => {
    if (open) setStep(0)
  }, [open])

  const finish = () => useWelcomeStore.getState().finish()
  const go = (to: number) => {
    setForward(to > step)
    setStep(to)
  }
  const last = step === STEPS.length - 1
  const Step = STEPS[step] ?? Welcome
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={next => {
        if (!next) finish()
      }}
    >
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog aria-label={t.label} className="w-[580px] max-w-[calc(100vw-32px)]">
            <AlertDialog.Header className="flex-col items-start gap-2">
              <Dots step={step} />
              <AlertDialog.Heading>{step === 0 ? t.title : t.steps[step]}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="h-[420px] max-h-[calc(100vh-220px)] flex-none overflow-y-auto">
              <div
                key={step}
                className={cn(
                  "welcome-step flex flex-col",
                  forward ? "[--welcome-shift:24px]" : "[--welcome-shift:-24px]",
                )}
              >
                <Step />
              </div>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              {!last && (
                <Button variant="tertiary" onPress={finish} className="mr-auto">
                  {t.skip}
                </Button>
              )}
              {step > 0 && (
                <Button variant="tertiary" onPress={() => go(step - 1)}>
                  {t.back}
                </Button>
              )}
              <Button
                key={step}
                autoFocus
                variant="primary"
                onPress={() => (last ? finish() : go(step + 1))}
              >
                {last ? t.finish : t.next}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

function Dots({ step }: { step: number }) {
  return (
    <div role="img" aria-label={t.progress(step + 1, STEPS.length)} className="flex gap-1">
      {STEPS.map((_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the steps never move.
          key={i}
          className={cn(
            "welcome-dot h-1.5 w-4 rounded-full",
            i === step ? "bg-accent" : "scale-x-[0.375] bg-default",
          )}
        />
      ))}
    </div>
  )
}

function Lead({ children }: { children: string }) {
  return <p className="pb-3 text-[13px] text-muted leading-[1.7]">{children}</p>
}

function Welcome() {
  return (
    <>
      <AnimatedLogo className="mx-auto mt-2 mb-6 size-28 flex-none" />
      <Lead>{t.intro}</Lead>
      <LanguageRow />
    </>
  )
}

function General() {
  return (
    <>
      <CloseWindowRow />
      <NotifyRow />
      <IconPrefetchRow />
      <UpdateRouteRow />
    </>
  )
}

function Sync() {
  const phase = useCaptureStore(s => s.status?.phase ?? null)
  const busy = useCaptureStore(s => s.busy)
  const { side } = useSyncSide(null)
  // This step has the auto start switch, so the question after the first start is not asked.
  useEffect(() => {
    useCaptureStore.getState().skipAutoStartQuestion()
  }, [])
  return (
    <>
      <Lead>{t.sync.body}</Lead>
      <div className="flex min-h-[52px] items-center gap-3 pb-3">
        {phase === "off" || phase === null ? (
          <>
            <Button
              variant="primary"
              isDisabled={phase === null || busy}
              onPress={() => void useCaptureStore.getState().start()}
              className="h-9 flex-none gap-2 rounded-[9px] px-3.5 font-medium text-[13px]"
            >
              <RefreshCw aria-hidden className="m-0 size-4" />
              {t.sync.start}
            </Button>
            <span className="text-[12px] text-muted">{t.sync.later}</span>
          </>
        ) : (
          side && (
            <div className="flex min-w-0 flex-col gap-0.5">
              <StatusDot tone={side.tone} halo className="font-medium text-sm">
                {side.label}
              </StatusDot>
              <span className="text-[12px] text-muted">{side.line}</span>
            </div>
          )
        )}
      </div>
      <GrantRow />
      <AutoStartRow />
    </>
  )
}

function Wishes() {
  const syncOff = useCaptureStore(s => (s.status?.phase ?? "off") === "off")
  return (
    <>
      <Lead>{t.wishes.body}</Lead>
      <WishAutoReadRow />
      {syncOff && <p className="pt-1 text-[12px] text-muted">{t.wishes.needsSync}</p>}
    </>
  )
}

function Done() {
  const finish = () => useWelcomeStore.getState().finish()
  return (
    <>
      <ul className="flex list-disc flex-col gap-2 pb-4 pl-5 text-[13px] leading-[1.7]">
        {t.done.tips.map(tip => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      <div>
        <ImportButton label={text.home.importFile} quiet onChosen={finish} />
      </div>
    </>
  )
}
