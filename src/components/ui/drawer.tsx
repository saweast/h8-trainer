import * as React from "react"
import { cn } from "cn"
import { Drawer as DrawerPrimitive } from "vaul"
import { useKeyboardViewport } from "@/lib/useKeyboardViewport"

function Drawer({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Root>) {
  // vaul 1.x turns its iOS scroll lock on for drawers opened through a trigger. That lock
  // scrolls the page to the top on open, and every press inside the sheet briefly switches it
  // off, scrolling the page back to where it was. iOS cancels a tap when the page scrolls under
  // the finger, so buttons in a drawer opened on a scrolled page didn't respond. Radix's overlay
  // already stops the page behind from scrolling, so the lock isn't needed. vaul's flag is
  // inverted: `false` is what switches its lock off.
  //
  // vaul's own keyboard handling (repositionInputs) counts on that lock: it lifts the sheet by the
  // keyboard's height, while Safari, unlocked, also scrolls the page to the focused field, so the
  // sheet went up twice and its bottom (the save button) ended up above the screen. DrawerContent
  // follows the visible area itself instead.
  return <DrawerPrimitive.Root data-slot="drawer" disablePreventScroll={false} repositionInputs={false} {...props} />
}

function DrawerTrigger({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Trigger>) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />
}

function DrawerPortal({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Portal>) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />
}

function DrawerClose({
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />
}

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Overlay>) {
  return (
    <DrawerPrimitive.Overlay
      data-slot="drawer-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DrawerContent({
  className,
  children,
  style,
  keyboardFill = false,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Content> & {
  /** While the on-screen keyboard is open, take the whole screen above it (search lists). */
  keyboardFill?: boolean
}) {
  // Sits on the keyboard and fits the screen above it; the content scrolls inside. `data-keyboard`
  // lets the content hide what it can do without meanwhile (group-data-[keyboard]/drawer-content).
  const keyboard = useKeyboardViewport()
  const fill = keyboard !== null && keyboardFill
  // the sheet just got shorter: keep the field being typed in on screen
  const visibleHeight = keyboard?.height
  React.useEffect(() => {
    const field = document.activeElement
    if (visibleHeight === undefined || !(field instanceof HTMLElement) || !field.closest('[data-slot=drawer-content]')) return
    field.scrollIntoView({ block: 'nearest' })
  }, [visibleHeight])
  const keyboardStyle: React.CSSProperties | undefined = keyboard
    ? fill
      ? { bottom: keyboard.bottom, height: keyboard.height, maxHeight: keyboard.height }
      : { bottom: keyboard.bottom, maxHeight: `calc(${keyboard.height}px - env(safe-area-inset-top) - 0.5rem)` }
    : undefined
  return (
    <DrawerPortal data-slot="drawer-portal">
      <DrawerOverlay />
      <DrawerPrimitive.Content
        data-slot="drawer-content"
        data-keyboard={keyboard ? '' : undefined}
        style={keyboardStyle ? { ...keyboardStyle, ...style } : style}
        className={cn(
          "group/drawer-content fixed z-50 flex h-auto flex-col bg-popover text-sm text-popover-foreground data-[vaul-drawer-direction=bottom]:inset-x-0 data-[vaul-drawer-direction=bottom]:bottom-0 data-[vaul-drawer-direction=bottom]:mt-24 data-[vaul-drawer-direction=bottom]:max-h-[80vh] data-[vaul-drawer-direction=bottom]:rounded-t-xl data-[vaul-drawer-direction=bottom]:border-t data-[vaul-drawer-direction=left]:inset-y-0 data-[vaul-drawer-direction=left]:left-0 data-[vaul-drawer-direction=left]:w-3/4 data-[vaul-drawer-direction=left]:rounded-r-xl data-[vaul-drawer-direction=left]:border-r data-[vaul-drawer-direction=right]:inset-y-0 data-[vaul-drawer-direction=right]:right-0 data-[vaul-drawer-direction=right]:w-3/4 data-[vaul-drawer-direction=right]:rounded-l-xl data-[vaul-drawer-direction=right]:border-l data-[vaul-drawer-direction=top]:inset-x-0 data-[vaul-drawer-direction=top]:top-0 data-[vaul-drawer-direction=top]:mb-24 data-[vaul-drawer-direction=top]:max-h-[80vh] data-[vaul-drawer-direction=top]:rounded-b-xl data-[vaul-drawer-direction=top]:border-b data-[vaul-drawer-direction=left]:sm:max-w-sm data-[vaul-drawer-direction=right]:sm:max-w-sm",
          fill && "rounded-none pt-safe",
          className
        )}
        {...props}
      >
        {fill ? null : (
          <div className="mx-auto mt-4 hidden h-1 w-[100px] shrink-0 rounded-full bg-muted group-data-[vaul-drawer-direction=bottom]/drawer-content:block" />
        )}
        {children}
      </DrawerPrimitive.Content>
    </DrawerPortal>
  )
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      className={cn(
        "flex flex-col gap-0.5 p-4 group-data-[vaul-drawer-direction=bottom]/drawer-content:text-center group-data-[vaul-drawer-direction=top]/drawer-content:text-center md:gap-0.5 md:text-left",
        className
      )}
      {...props}
    />
  )
}

function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      data-slot="drawer-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
}
