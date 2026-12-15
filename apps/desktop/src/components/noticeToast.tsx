// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, toast } from "@heroui/react"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/cn"

type Action = { label: string; primary?: boolean; onPress?: () => void }

/** A toast that stays until closed, with its buttons under the text as in the design; its id. */
export function notice(
  Icon: LucideIcon,
  tone: "info" | "success" | "danger",
  title: string,
  body: ReactNode,
  actions: Action[],
) {
  const id: string = toast(title, {
    variant: tone === "info" ? "default" : tone,
    indicator: <Icon aria-hidden className="size-[18px]" />,
    description: (
      <>
        {body}
        <span className="mt-2 flex gap-2">
          {actions.map(action => (
            <Button
              key={action.label}
              variant={action.primary ? "primary" : "outline"}
              onPress={() => {
                toast.close(id)
                action.onPress?.()
              }}
              className={cn("btn-s text-[12px]", action.primary && "font-semibold")}
            >
              {action.label}
            </Button>
          ))}
        </span>
      </>
    ),
    timeout: 0,
  })
  return id
}
