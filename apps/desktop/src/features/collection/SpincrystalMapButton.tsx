// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown, toast } from "@heroui/react"
import { MapPin } from "lucide-react"
import { useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { Tip } from "@/components/Tip"
import { text } from "@/i18n"
import { openSpincrystalMap, toBackendError } from "@/lib/backend"

const t = text.spincrystalPage

function openMarker(id: number) {
  openSpincrystalMap(id).catch((error: unknown) => {
    toast(text.collection.searchFailed, {
      description: toBackendError(error).message,
      variant: "danger",
      timeout: 0,
    })
  })
}

export function SpincrystalMapButton({
  label,
  markers,
}: {
  label: string
  markers: readonly number[]
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [first] = markers
  if (first === undefined) return null
  const multiple = markers.length > 1
  const name = t.openMap(label)
  const button = (
    <Button
      isIconOnly
      variant="ghost"
      aria-label={name}
      className="btn-s min-w-0 text-muted hover:text-foreground"
      onPress={multiple ? undefined : () => openMarker(first)}
    >
      <MapPin aria-hidden className="size-3.5" />
    </Button>
  )
  return (
    <Tip content={menuOpen ? undefined : name} className="-my-1.5 flex flex-none">
      {multiple ? (
        <Dropdown onOpenChange={setMenuOpen}>
          {button}
          <Dropdown.Popover placement="bottom start" offset={6} className="pop pop--menu min-w-32">
            <MenuHighlight />
            <Dropdown.Menu aria-label={name}>
              {markers.map((id, index) => (
                <Dropdown.Item
                  key={id}
                  id={id}
                  textValue={t.location(index + 1)}
                  onAction={() => openMarker(id)}
                >
                  {t.location(index + 1)}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      ) : (
        button
      )}
    </Tip>
  )
}
