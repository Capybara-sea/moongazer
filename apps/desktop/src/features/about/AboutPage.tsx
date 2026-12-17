// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import channelQr from "@community/qq-channel.svg"
import groupQr from "@community/qq-group.svg"
import { Button } from "@heroui/react"
import {
  Compass,
  ExternalLink,
  FolderOpen,
  type LucideIcon,
  MessagesSquare,
  Users,
} from "lucide-react"
import { type ReactNode, useState } from "react"
import { AnimatedLogo } from "@/components/brand/AnimatedLogo"
import { CopyLink } from "@/components/CopyLink"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { text } from "@/i18n"
import { openChannel, openGroupChat, openHomepage, openLogDir, toBackendError } from "@/lib/backend"
import { WINDOWS } from "@/lib/platform"
import { useRoute } from "@/lib/route"
import { useUpdateStore } from "@/stores/updateStore"
import { useWelcomeStore } from "@/stores/welcomeStore"
import { ChangelogPage } from "./ChangelogPage"
import { FaqPage } from "./FaqPage"
import { LicensesPage } from "./LicensesPage"
import { QrButton } from "./QrButton"
import { SUBPAGES, SubpageLink } from "./subpages"
import { UpdateCard } from "./UpdateCard"

/**
 * About, or a page inside it: the third-party licenses at #/about/licenses,
 * the changelog at #/about/changelog, the FAQ at #/about/faq. The page stays
 * mounted while others are shown, so it keeps its own view rather than
 * reading the route of whatever page is in front.
 */
export function AboutPage() {
  const route = useRoute()
  const [view, setView] = useState(route.page === "about" ? route.param : undefined)
  if (route.page === "about" && route.param !== view) setView(route.param)
  if (view === SUBPAGES.licenses) return <LicensesPage />
  if (view === SUBPAGES.changelog) return <ChangelogPage />
  if (view === SUBPAGES.faq) return <FaqPage />
  return <About />
}

function About() {
  const info = useUpdateStore(s => s.info)
  const loadError = useUpdateStore(s => s.loadError)

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      {loadError && <Notice tone="err" title={text.update.loadFailed} detail={loadError} />}
      <Panel
        aria-label={text.appName}
        className="flex-row flex-wrap items-center gap-6 rounded-[18px] px-6 py-5.5"
      >
        <AnimatedLogo className="size-32 flex-none" />
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-2.5">
          <div className="flex flex-col gap-0.5">
            <h1 className="font-semibold text-2xl leading-[1.3] tracking-[0.04em]">
              {text.appName}{" "}
              <span className="font-normal text-muted text-sm tracking-normal">
                {text.appNameLatin}
              </span>
            </h1>
            <span className="text-[13px] text-muted">{text.about.tagline}</span>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[13px]">
            <dt className="text-muted">{text.about.version}</dt>
            <dd className="tabular">{info?.version ?? "-"}</dd>
            <dt className="text-muted">{text.about.mode}</dt>
            <dd>{info ? (info.portable ? text.about.portable : text.about.installed) : "-"}</dd>
            <dt className="text-muted">{text.about.license}</dt>
            <dd>{text.about.licenseValue}</dd>
          </dl>
          <p className="glass-inset rounded-[12px] bg-surface-secondary px-3 py-2 text-[12px] text-muted">
            {text.about.disclaimer}
          </p>
        </div>
      </Panel>
      {WINDOWS && <UpdateCard />}
      <Panel aria-label={text.about.help} className="gap-0 pt-4 pb-1.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-[15px]">{text.about.help}</h2>
          <SubpageLink to={SUBPAGES.faq} label={text.faq.title} />
        </div>
        <ActionRow
          title={text.about.log}
          hint={text.about.logHint}
          icon={FolderOpen}
          label={text.about.openLog}
          failed={text.about.openLogFailed}
          run={openLogDir}
        />
        <ActionRow
          title={text.about.homepage}
          hint={text.about.homepageHint}
          icon={ExternalLink}
          label={text.about.openHomepage}
          failed={text.about.openHomepageFailed}
          run={openHomepage}
        />
        <ActionRow
          title={text.about.groupChat}
          hint={
            <>
              {text.about.groupChatJoin}{" "}
              <CopyLink
                value={text.about.groupNumber}
                label={text.about.copyGroupNumber}
                copiedLabel={text.about.groupNumberCopied}
              />
              {text.about.groupChatRest}
            </>
          }
          icon={Users}
          label={text.about.joinGroupChat}
          failed={text.about.openHomepageFailed}
          run={openGroupChat}
          beside={
            <QrButton
              label={text.about.showGroupQr}
              title={text.about.groupChat}
              src={groupQr}
              alt={text.about.groupQrAlt}
              hint={text.about.groupQrHint}
            />
          }
        />
        <ActionRow
          title={text.about.channel}
          hint={
            <>
              {text.about.channelName}{" "}
              <CopyLink
                value={text.about.channelNumber}
                label={text.about.copyChannelNumber}
                copiedLabel={text.about.channelNumberCopied}
              />
              {text.about.channelRest}
            </>
          }
          icon={MessagesSquare}
          label={text.about.openChannel}
          failed={text.about.openHomepageFailed}
          run={openChannel}
          beside={
            <QrButton
              label={text.about.showChannelQr}
              title={text.about.channel}
              src={channelQr}
              alt={text.about.channelQrAlt}
              hint={text.about.channelQrHint}
            />
          }
        />
        <ActionRow
          title={text.welcome.label}
          hint={text.welcome.reopenHint}
          icon={Compass}
          label={text.welcome.reopen}
          failed={text.welcome.label}
          run={async () => useWelcomeStore.getState().show()}
        />
      </Panel>
      <Credits />
      <p className="pt-2 pb-1 text-center text-[12px] text-muted leading-[2] tracking-[0.12em]">
        {text.about.letter.map(line => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
    </div>
  )
}

type ActionProps = {
  title: string
  hint: ReactNode
  icon: LucideIcon
  label: string
  /** Put before the error's message. */
  failed: string
  run: () => Promise<void>
  /** Another control, left of the button. */
  beside?: ReactNode
}

function ActionRow({ title, hint, icon: Icon, label, failed, run, beside }: ActionProps) {
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex items-center justify-between gap-6 border-(--separator) border-t py-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{title}</span>
        <span className="text-[12px] text-muted">{hint}</span>
        {error && <span className="select-text text-[12px] text-(--err)">{error}</span>}
      </div>
      <div className="flex flex-none gap-2">
        {beside}
        <Button
          variant="outline"
          onPress={() => {
            setError(null)
            run().catch((e: unknown) =>
              setError(text.withReason(failed, toBackendError(e).message)),
            )
          }}
          className="flex-none gap-1.5 px-3.5 font-normal text-[13px]"
        >
          <Icon aria-hidden className="m-0 size-[15px]" />
          {label}
        </Button>
      </div>
    </div>
  )
}

function Credits() {
  return (
    <Panel aria-label={text.about.credits}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[15px]">{text.about.credits}</h2>
        <SubpageLink to={SUBPAGES.licenses} label={text.about.thirdParty} />
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2 text-[13px]">
        {text.about.creditList.map(credit => (
          <li
            key={credit.name}
            className="glass-inset flex flex-col gap-px rounded-[12px] bg-surface-secondary px-3 py-2.5"
          >
            <span className="break-words font-medium">{credit.name}</span>
            <span className="text-[12px] text-muted">{credit.what}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
