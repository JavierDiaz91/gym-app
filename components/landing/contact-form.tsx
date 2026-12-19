
"use client"

import Link from "next/link"
import { useState, type FormEvent } from "react"

import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  AlertCircle,
} from "lucide-react"

const businessTypes = ["Gimnasio", "Entrenador personal", "Centro de entrenamiento funcional", "Estudio / actividades grupales", "Otro centro de entrenamiento", "Otro"] as const

const initialForm = {
  businessType: "",
  name: "",
  gym: "",
  email: "",
  phone: "",
  locality: "",
  message: "",
  website: "",
}

const inputClass =
  "w-full min-w-0 rounded-lg border border-landing-line/25 dark:border-landing-line/10 bg-landing-card px-3 py-2.5 text-base text-landing-ink placeholder:text-landing-subtle outline-none transition-colors hover:border-landing-line/40 dark:hover:border-landing-line/20 focus:border-landing-brand focus:ring-1 focus:ring-landing-brand disabled:opacity-60 sm:text-sm"

const labelClass =
  "mb-1.5 block text-xs font-medium leading-relaxed text-landing-copy sm:text-sm"

export function ContactForm() {
  const [form, setForm] = useState(initialForm)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")

  function updateField(
    field: keyof typeof initialForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }))
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (loading) return

    setLoading(true)
    setError("")

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: form.name,
          gym: form.gym,
          email: form.email,
          phone: form.phone,
          locality: form.locality,
          website: form.website,
          message: `Tipo de actividad: ${form.businessType}\n\n${form.message}`,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        setError(
          data.error ||
            "No pudimos enviar tu solicitud."
        )
        return
      }

      setSuccess(true)
      setForm(initialForm)
    } catch {
      setError(
        "No pudimos conectar con el servidor. Intentá nuevamente."
      )
    } finally {
      setLoading(false)
    }
  }

  /* Confirmación de envío */
  if (success) {
    return (
      <div
        role="status"
        className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-[#00d5d0]/20 bg-[#00d5d0]/5 p-5 text-center sm:p-6"
      >

        <CheckCircle2
          aria-hidden="true"
          className="mb-4 size-12 text-landing-brand"
        />

        <h3 className="text-2xl font-semibold text-landing-ink">
          ¡Solicitud enviada!
        </h3>

        <p className="mt-3 max-w-sm text-sm leading-relaxed text-landing-muted">
          Gracias por tu interés en Kivra.
          Pronto nos comunicaremos con vos para
          conocer las necesidades de tu actividad.
        </p>

        <button
          type="button"
          onClick={() => setSuccess(false)}
          className="mt-5 text-sm font-medium text-landing-brand hover:underline"
        >
          Enviar otra consulta
        </button>

      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3.5"
      aria-busy={loading}
    >

      <div>
        <label htmlFor="contact-business-type" className={labelClass}>Tipo de actividad *</label>
        <select id="contact-business-type" required disabled={loading} value={form.businessType} onChange={(e) => updateField("businessType", e.target.value)} className={inputClass}>
          <option value="" disabled>Seleccioná tu actividad</option>
          {businessTypes.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>

      {/* Datos personales y comerciales */}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">

        {/* Nombre y apellido */}
        <div className="min-w-0">

          <label
            htmlFor="contact-name"
            className={labelClass}
          >
            Nombre y apellido *
          </label>

          <input
            id="contact-name"
            type="text"
            autoComplete="name"
            placeholder="Tu nombre"
            required
            minLength={2}
            maxLength={100}
            disabled={loading}
            value={form.name}
            onChange={(e) =>
              updateField("name", e.target.value)
            }
            className={inputClass}
          />

        </div>

        {/* Nombre comercial o profesional */}
        <div className="min-w-0">

          <label
            htmlFor="contact-gym"
            className={labelClass}
          >
            Nombre comercial o profesional *
          </label>

          <input
            id="contact-gym"
            type="text"
            autoComplete="organization"
            placeholder="Tu negocio o nombre profesional"
            required
            minLength={2}
            maxLength={120}
            disabled={loading}
            value={form.gym}
            onChange={(e) =>
              updateField("gym", e.target.value)
            }
            className={inputClass}
          />

        </div>

        {/* Correo electrónico */}
        <div className="min-w-0">

          <label
            htmlFor="contact-email"
            className={labelClass}
          >
            Correo electrónico *
          </label>

          <input
            id="contact-email"
            type="email"
            autoComplete="email"
            placeholder="nombre@correo.com"
            required
            maxLength={254}
            disabled={loading}
            value={form.email}
            onChange={(e) =>
              updateField("email", e.target.value)
            }
            className={inputClass}
          />

        </div>

        {/* Teléfono / WhatsApp */}
        <div className="min-w-0">

          <label
            htmlFor="contact-phone"
            className={labelClass}
          >
            Teléfono / WhatsApp *
          </label>

          <input
            id="contact-phone"
            type="tel"
            autoComplete="tel"
            placeholder="+54 9 ..."
            required
            minLength={6}
            maxLength={30}
            disabled={loading}
            value={form.phone}
            onChange={(e) =>
              updateField("phone", e.target.value)
            }
            className={inputClass}
          />

        </div>

      </div>

      {/* Localidad */}
      <div className="min-w-0">

        <label
          htmlFor="contact-locality"
          className={labelClass}
        >
          Localidad *
        </label>

        <input
          id="contact-locality"
          type="text"
          autoComplete="address-level2"
          placeholder="Ciudad, provincia"
          required
          minLength={2}
          maxLength={100}
          disabled={loading}
          value={form.locality}
          onChange={(e) =>
            updateField("locality", e.target.value)
          }
          className={inputClass}
        />

      </div>

      {/* Mensaje opcional */}
      <div className="min-w-0">

        <label
          htmlFor="contact-message"
          className={labelClass}
        >
          Mensaje (opcional)
        </label>

        <textarea
          id="contact-message"
          rows={2}
          maxLength={1400}
          placeholder="Contanos cuántos alumnos tenés y qué necesitás organizar..."
          disabled={loading}
          value={form.message}
          onChange={(e) =>
            updateField("message", e.target.value)
          }
          className={`${inputClass} resize-y`}
        />

        <p className="mt-1 text-right text-xs text-landing-subtle">
          {form.message.length}/1400
        </p>

      </div>

      {/* Campo oculto antispam */}
      <div
        className="hidden"
        aria-hidden="true"
      >

        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={(e) =>
            updateField("website", e.target.value)
          }
        />

      </div>

      {/* Mensaje de error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-landing-danger"
        >

          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />

          <span>{error}</span>

        </div>
      )}

      {/* Botón de envío */}
      <button
        type="submit"
        disabled={loading}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00d5d0] px-5 py-3 text-sm font-semibold text-[#071320] shadow-[0_0_25px_rgba(0,213,208,0.12)] transition-colors hover:bg-[#2ae8e2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-brand disabled:cursor-not-allowed disabled:opacity-60"
      >

        {loading ? (
          <>
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin"
            />

            Enviando solicitud...
          </>
        ) : (
          <>
            Solicitar una demo

            <ArrowRight
              aria-hidden="true"
              className="size-4"
            />
          </>
        )}

      </button>

      {/* Privacidad */}
      <div className="flex items-start justify-center gap-2 text-center text-xs leading-relaxed text-landing-muted">

        <ShieldCheck
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-landing-brand"
        />

        <p>
          Tus datos serán utilizados para responder tu consulta.
          Conocé nuestra{" "}

          <Link
            href="/privacidad"
            target="_blank"
            rel="noopener noreferrer"
            className="text-landing-brand hover:underline"
          >
            Política de privacidad
          </Link>.
        </p>

      </div>

    </form>
  )
}
