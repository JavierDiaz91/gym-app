
"use client"

import {
  ImageIcon,
  Maximize2,
  Monitor,
  Smartphone,
} from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog"

import { cn } from "@/lib/utils"

interface ProductPreviewProps {
  src: string | null
  title: string
  description?: string
  variant?: "desktop" | "mobile" | "default"
  priority?: boolean
  className?: string
  imageClassName?: string
  aspectRatio?:
    | "video"
    | "landscape"
    | "portrait"
    | "square"
    | "natural"
  showCaption?: boolean
  showHeader?: boolean
}

const aspectClasses = {
  video: "aspect-video",
  landscape: "aspect-[4/3]",
  portrait: "aspect-[9/16]",
  square: "aspect-square",
  natural: "min-h-0",
} as const

export function ProductPreview({
  src,
  title,
  description,
  variant = "desktop",
  priority = false,
  className,
  imageClassName,
  aspectRatio,
  showCaption = false,
  showHeader = true,
}: ProductPreviewProps) {
  const isMobile = variant === "mobile"

  const DeviceIcon = isMobile
    ? Smartphone
    : Monitor

  const ratio =
    aspectRatio ?? (isMobile ? "portrait" : "video")

  const isNatural = ratio === "natural"

  const frameClass = aspectClasses[ratio]

  return (
    <div
      className={cn(
        "group relative w-full min-w-0 overflow-hidden",
        "rounded-xl border border-white/[0.09]",
        "bg-[#080f19] shadow-lg shadow-black/15",
        "transition-colors duration-200",
        "hover:border-[#00d5d0]/25",
        className
      )}
    >
      {/* Barra superior compacta */}
      {showHeader && variant !== "default" && (
        <div className="flex min-h-9 min-w-0 items-center gap-2 border-b border-white/[0.07] bg-[#101c29] px-2.5 sm:gap-3 sm:px-3">

          <div
            aria-hidden="true"
            className="flex shrink-0 items-center gap-1.5"
          >
            <span className="size-1.5 rounded-full bg-red-400/70" />
            <span className="size-1.5 rounded-full bg-amber-400/70" />
            <span className="size-1.5 rounded-full bg-emerald-400/70" />
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">

            <DeviceIcon
              aria-hidden="true"
              className="size-3 shrink-0 text-[#00d5d0]"
            />

            <span className="min-w-0 truncate text-[10px] font-medium text-slate-300 sm:text-[11px]">
              Kivra · {title}
            </span>

          </div>

          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-[#00d5d0]"
          />

        </div>
      )}

      {/* Captura del producto */}
      {src ? (
        <Dialog>
          <DialogTrigger asChild>

            <button
              type="button"
              aria-label={`Ampliar imagen de ${title}`}
              className={cn(
                "relative block w-full min-w-0 cursor-zoom-in",
                "overflow-hidden focus-visible:outline-none",
                "focus-visible:ring-2 focus-visible:ring-inset",
                "focus-visible:ring-[#00d5d0]"
              )}
            >

              <div
                className={cn(
                  "relative flex w-full min-w-0 items-center justify-center",
                  "overflow-hidden bg-[#080f19]",
                  frameClass
                )}
              >

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`Vista de ${title} en Kivra`}
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority ? "high" : "auto"}
                  decoding="async"
                  className={cn(
                    isNatural
                      ? "block h-auto max-h-[520px] w-full object-contain"
                      : "absolute inset-0 h-full w-full object-contain",
                    imageClassName
                  )}
                />

                {/* Control de ampliación */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-2 right-2",
                    "flex size-8 items-center justify-center sm:size-9",
                    "rounded-lg border border-white/15",
                    "bg-[#071320]/90 text-white",
                    "shadow-md backdrop-blur-sm",
                    "transition-colors duration-200",
                    "group-hover:border-[#00d5d0]/40",
                    "group-hover:text-[#00d5d0]"
                  )}
                >
                  <Maximize2 className="size-3.5 sm:size-4" />
                </span>

              </div>

            </button>

          </DialogTrigger>

          {/* Visor ampliado */}
          <DialogContent
            className={cn(
              "w-[calc(100%-1.5rem)]",
              "max-h-[92dvh] overflow-y-auto",
              "sm:max-w-[min(1400px,95vw)]",
              "border-white/10 bg-[#0b1522]",
              "p-3 text-white sm:p-5"
            )}
          >

            <DialogTitle className="pr-8 text-lg font-semibold sm:text-xl">
              {title}
            </DialogTitle>

            <DialogDescription className="text-sm text-slate-400">
              {description ??
                "Conocé la experiencia de Kivra en detalle."}
            </DialogDescription>

            <div className="flex min-w-0 items-center justify-center overflow-hidden rounded-lg border border-white/[0.07] bg-[#080f19]">

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Vista ampliada de ${title}`}
                className="block h-auto max-h-[76dvh] w-auto max-w-full object-contain"
              />

            </div>

          </DialogContent>

        </Dialog>
      ) : (
        /* Estado sin imagen */
        <div
          className={cn(
            "relative flex flex-col items-center justify-center",
            "gap-2.5 overflow-hidden p-4 text-center",
            "bg-gradient-to-br from-[#102432] to-[#080f19]",
            isNatural ? "aspect-video" : frameClass
          )}
        >

          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#00d5d0]/15 bg-[#00d5d0]/10">

            <ImageIcon
              aria-hidden="true"
              className="size-5 text-[#00d5d0]"
            />

          </div>

          <p className="text-sm font-medium text-slate-200">
            {title}
          </p>

          {description && (
            <p className="max-w-xs text-xs leading-relaxed text-slate-400">
              {description}
            </p>
          )}

        </div>
      )}

      {/* Pie de imagen opcional */}
      {showCaption && description && src && (
        <div className="border-t border-white/[0.07] bg-[#0b1522] px-3 py-2.5">

          <p className="text-xs leading-relaxed text-slate-400">
            {description}
          </p>

        </div>
      )}

    </div>
  )
}
