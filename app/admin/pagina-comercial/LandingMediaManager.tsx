"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ImageIcon,
  UploadCloud,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Images,
  Layers3,
  ShieldCheck,
  X,
  RefreshCw,
  Eye,
} from "lucide-react";

import {
  LANDING_MEDIA_SLOTS,
  LANDING_MEDIA_MAX_BYTES,
  LANDING_MEDIA_ALLOWED_TYPES,
  type LandingMediaKey,
  type LandingMediaConfig,
  type LandingMediaAsset,
} from "@/lib/landing/media-config";

const API = "/api/admin/landing-media";

type ApiResponse = {
  success: boolean;
  media?: LandingMediaConfig;
  asset?: LandingMediaAsset | null;
  writesEnabled?: boolean;
  error?: string;
  warning?: string;
};

type Preview = {
  key: LandingMediaKey;
  file: File;
  url: string;
  expectedPathname: string | null;
};

type RestoreSelection = {
  key: LandingMediaKey;
  expectedPathname: string;
};

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

type Feedback = {
  type: "success" | "error" | "warning";
  message: string;
};

async function readResponse(
  response: Response
): Promise<ApiResponse> {
  const data: ApiResponse = await response.json();

  if (!response.ok || !data.success) {
    throw new ApiError(
      data.error || "No se pudo completar la operación.",
      response.status
    );
  }

  return data;
}

export function LandingMediaManager() {
  const [media, setMedia] =
    useState<LandingMediaConfig>({});

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [writesEnabled, setWritesEnabled] = useState(false);

  const [busy, setBusy] =
    useState<LandingMediaKey | null>(null);

  const [preview, setPreview] =
    useState<Preview | null>(null);

  const [restoreSelection, setRestoreSelection] =
    useState<RestoreSelection | null>(null);
  const restoreKey = restoreSelection?.key ?? null;

  const [feedback, setFeedback] =
    useState<Feedback | null>(null);

  const previewUrl = useRef<string | null>(null);
  const operationLock = useRef(false);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    setLoaded(false);
    setWritesEnabled(false);

    try {
      const response = await fetch(API, {
        cache: "no-store",
      });

      const data = await readResponse(response);

      setMedia(data.media ?? {});
      setWritesEnabled(data.writesEnabled === true);
      setLoaded(true);
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo cargar la configuración.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  useEffect(() => {
    return () => {
      if (previewUrl.current) {
        URL.revokeObjectURL(previewUrl.current);
      }
    };
  }, []);

  function closePreview() {
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }

    setPreview(null);
  }

  function selectImage(
    key: LandingMediaKey,
    file?: File
  ) {
    if (!file || operationLock.current) return;

    setFeedback(null);

    if (
      !LANDING_MEDIA_ALLOWED_TYPES.some(
        (type) => type === file.type
      )
    ) {
      setFeedback({
        type: "error",
        message: "Seleccioná una imagen JPG, PNG o WebP.",
      });
      return;
    }

    if (
      file.size <= 0 ||
      file.size > LANDING_MEDIA_MAX_BYTES
    ) {
      setFeedback({
        type: "error",
        message: "La imagen debe pesar como máximo 2 MB.",
      });
      return;
    }

    closePreview();

    const url = URL.createObjectURL(file);
    previewUrl.current = url;

    setPreview({
      key,
      file,
      url,
      expectedPathname: media[key]?.pathname ?? null,
    });
  }

  async function publishImage() {
    if (
      !preview ||
      !loaded ||
      !writesEnabled ||
      operationLock.current
    ) {
      return;
    }

    operationLock.current = true;

    const { key, file, expectedPathname } = preview;

    setBusy(key);
    setFeedback(null);

    try {
      const formData = new FormData();

      formData.append("slot", key);
      formData.append("image", file);
      formData.append("expectedPathname", expectedPathname ?? "");

      const response = await fetch(API, {
        method: "POST",
        body: formData,
      });

      const data = await readResponse(response);

      if (!data.asset) {
        throw new Error(
          "No se recibió la imagen publicada."
        );
      }

      const asset = data.asset;

      setMedia((current) => ({
        ...current,
        [key]: asset,
      }));

      closePreview();

      setFeedback({
        type: data.warning ? "warning" : "success",
        message: data.warning ?? "Imagen publicada correctamente.",
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        closePreview();
        setFeedback({ type: "error", message: error.message });
        await loadMedia();
        return;
      }
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo publicar la imagen.",
      });
    } finally {
      operationLock.current = false;
      setBusy(null);
    }
  }

  async function restoreImage() {
    if (
      !restoreSelection ||
      !loaded ||
      !writesEnabled ||
      operationLock.current
    ) {
      return;
    }

    operationLock.current = true;

    const { key, expectedPathname } = restoreSelection;

    setBusy(key);
    setFeedback(null);

    try {
      const response = await fetch(
        `${API}?${new URLSearchParams({ slot: key, expectedPathname })}`,
        { method: "DELETE" }
      );

      const data = await readResponse(response);

      setMedia((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });

      setRestoreSelection(null);

      setFeedback({
        type: data.warning ? "warning" : "success",
        message: data.warning ?? "Configuración original restaurada.",
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setRestoreSelection(null);
        setFeedback({ type: "error", message: error.message });
        await loadMedia();
        return;
      }
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo restaurar la imagen.",
      });
    } finally {
      operationLock.current = false;
      setBusy(null);
    }
  }

  const customCount = Object.keys(media).length;

  const originalCount = LANDING_MEDIA_SLOTS.filter(
    (slot) => slot.fallback && !media[slot.key]
  ).length;

  const emptyCount =
    LANDING_MEDIA_SLOTS.length -
    customCount -
    originalCount;

  const stats = [
    {
      label: "Espacios disponibles",
      value: LANDING_MEDIA_SLOTS.length,
      icon: Layers3,
    },
    {
      label: "Imágenes originales",
      value: originalCount,
      icon: Images,
    },
    {
      label: "Personalizadas",
      value: customCount,
      icon: CheckCircle2,
    },
    {
      label: "Pendientes",
      value: emptyCount,
      icon: ImageIcon,
    },
  ];

  const activeSlot = LANDING_MEDIA_SLOTS.find(
    (slot) => slot.key === preview?.key
  );

  const restoringSlot = LANDING_MEDIA_SLOTS.find(
    (slot) => slot.key === restoreKey
  );

  return (
    <div className="min-w-0 space-y-6">
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                {label}
              </p>

              <Icon className="size-5 shrink-0 text-primary" />
            </div>

            <p className="mt-3 text-3xl font-bold tracking-tight">
              {loading || !loaded ? "—" : value}
            </p>
          </div>
        ))}
      </section>

      <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />

        <div className="space-y-1">
          <p className="text-sm font-semibold">
            Contenido público de Kivra
          </p>

          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Utilizá exclusivamente capturas demostrativas.
            No publiques datos personales, información
            financiera real ni información privada de gimnasios.
          </p>
        </div>
      </div>

      {loaded && !writesEnabled && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <AlertTriangle className="size-5 shrink-0 text-amber-500" />

          <div>
            <p className="text-sm font-semibold">
              Modo de solo lectura
            </p>

            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              La publicación y restauración de imágenes
              se encuentran temporalmente deshabilitadas.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/5"
              : feedback.type === "warning"
                ? "border-amber-500/30 bg-amber-500/5"
                : "border-destructive/30 bg-destructive/5"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />
          ) : (
            <AlertTriangle className={`size-5 shrink-0 ${feedback.type === "warning" ? "text-amber-500" : "text-destructive"}`} />
          )}

          <p className="flex-1">{feedback.message}</p>

          <button
            type="button"
            aria-label="Cerrar mensaje"
            onClick={() => setFeedback(null)}
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold sm:text-xl">
              Contenido visual
            </h2>

            <p className="text-xs text-muted-foreground sm:text-sm">
              JPG, PNG o WebP · Máximo 2 MB por imagen
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadMedia()}
            aria-label="Actualizar contenido comercial"
            disabled={loading || busy !== null || preview !== null || restoreKey !== null}
            className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm transition-colors hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw
              className={`size-4 ${
                loading ? "animate-spin" : ""
              }`}
            />
            <span className="hidden sm:inline">
              Actualizar
            </span>
          </button>
        </div>

        {loading ? (
          <div className="flex min-h-52 items-center justify-center gap-3 rounded-2xl border border-border bg-card text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-primary" />
            Cargando contenido comercial...
          </div>
        ) : !loaded ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No se pudo recuperar la configuración.
            Utilizá el botón Actualizar para reintentar.
          </div>
        ) : (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {LANDING_MEDIA_SLOTS.map((slot) => {
              const asset = media[slot.key];
              const imageUrl = asset?.url ?? slot.fallback;

              const disabled =
                !writesEnabled ||
                busy !== null ||
                preview !== null ||
                restoreKey !== null;

              return (
                <article
                  key={slot.key}
                  className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md"
                >
                  <div className="relative flex aspect-video items-center justify-center overflow-hidden border-b border-border bg-muted/40">
                    {imageUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageUrl}
                          alt={slot.title}
                          loading="lazy"
                          className="h-full w-full object-contain p-2"
                        />

                        <a
                          href={imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Ver ${slot.title}`}
                          className="absolute right-3 top-3 rounded-lg border border-border bg-background/90 p-2 shadow-sm transition-colors hover:bg-muted"
                        >
                          <Eye className="size-4" />
                        </a>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <ImageIcon className="size-10 opacity-40" />
                        <span className="text-xs">
                          Sin imagen asignada
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 p-4">
                    <div>
                      <div className="mb-2">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ${
                            asset
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {asset
                            ? "Personalizada"
                            : slot.fallback
                              ? "Imagen original"
                              : "Pendiente"}
                        </span>
                      </div>

                      <h3 className="font-semibold">
                        {slot.title}
                      </h3>

                      <p className="mt-1 text-xs text-muted-foreground">
                        {slot.description}
                      </p>

                      {asset && (
                        <p className="mt-2 text-[11px] text-muted-foreground">
                          Actualizada:{" "}
                          {new Date(
                            asset.updatedAt
                          ).toLocaleString("es-AR", {
                            timeZone:
                              "America/Argentina/Buenos_Aires",
                          })}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <label
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border px-3 py-2.5 text-xs font-medium transition-colors ${
                          disabled
                            ? "cursor-not-allowed opacity-50"
                            : "cursor-pointer hover:border-primary/40 hover:bg-primary/5"
                        }`}
                      >
                        {busy === slot.key ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <UploadCloud className="size-4" />
                        )}

                        {imageUrl
                          ? "Cambiar imagen"
                          : "Cargar imagen"}

                        <input
                          type="file"
                          aria-label={`Seleccionar imagen para ${slot.title}`}
                          accept="image/jpeg,image/png,image/webp"
                          disabled={disabled}
                          className="sr-only"
                          onChange={(event) => {
                            selectImage(
                              slot.key,
                              event.target.files?.[0]
                            );

                            event.target.value = "";
                          }}
                        />
                      </label>

                      {asset && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            setRestoreSelection({ key: slot.key, expectedPathname: asset.pathname })
                          }
                          aria-label={`Restaurar ${slot.title}`}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-2.5 text-xs transition-colors hover:bg-muted disabled:opacity-50"
                        >
                          <RotateCcw className="size-4" />
                          Restaurar
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {preview && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="landing-preview-title"
            className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="landing-preview-title"
                  className="text-lg font-semibold"
                >
                  Vista previa
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                  {activeSlot?.title}
                </p>
              </div>

              <button
                type="button"
                disabled={busy !== null}
                onClick={closePreview}
                aria-label="Cerrar vista previa"
                className="rounded-lg p-2 hover:bg-muted disabled:opacity-50"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-4 flex min-h-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.url}
                alt="Vista previa de la imagen seleccionada"
                className="max-h-[45dvh] w-full object-contain"
              />
            </div>

            <p className="mt-3 break-all text-xs text-muted-foreground">
              {preview.file.name} ·{" "}
              {(preview.file.size / 1024).toFixed(0)} KB
            </p>

            <p className="mt-3 text-sm text-muted-foreground">
              La imagen será optimizada y quedará disponible
              públicamente al confirmar la publicación.
            </p>

            {feedback?.type === "error" && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {feedback.message}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busy !== null}
                onClick={closePreview}
                className="rounded-xl border border-border px-4 py-2.5 text-sm hover:bg-muted disabled:opacity-50"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={!writesEnabled || busy !== null}
                onClick={() => void publishImage()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <UploadCloud className="size-4" />
                )}

                {busy ? "Publicando..." : "Publicar imagen"}
              </button>
            </div>
          </section>
        </div>
      )}

      {restoreKey && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="landing-restore-title"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl"
          >
            <RotateCcw className="mb-4 size-8 text-primary" />

            <h2
              id="landing-restore-title"
              className="text-lg font-semibold"
            >
              Restaurar imagen
            </h2>

            <p className="mt-2 text-sm text-muted-foreground">
              Se quitará la imagen personalizada de{" "}
              <strong>{restoringSlot?.title}</strong>.
              {restoringSlot?.fallback
                ? " Volverá a mostrarse la imagen original."
                : " El espacio quedará sin imagen asignada."}
            </p>

            {feedback?.type === "error" && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {feedback.message}
              </p>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setRestoreSelection(null)}
                className="rounded-xl border border-border px-4 py-2.5 text-sm hover:bg-muted disabled:opacity-50"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={!writesEnabled || busy !== null}
                onClick={() => void restoreImage()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {busy && (
                  <Loader2 className="size-4 animate-spin" />
                )}

                {busy ? "Restaurando..." : "Restaurar"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
