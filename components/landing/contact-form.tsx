"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

const initialForm = {
  name: "",
  gym: "",
  email: "",
  phone: "",
  locality: "",
  message: "",
  website: "",
};

const inputClass =
  "w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#00d5d0] focus:ring-1 focus:ring-[#00d5d0] disabled:opacity-60";

const labelClass =
  "mb-2 block text-sm font-medium text-slate-300";

export function ContactForm() {
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  function updateField(
    field: keyof typeof initialForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setError(
          data.error ||
            "No pudimos enviar tu solicitud."
        );
        return;
      }

      setSuccess(true);
      setForm(initialForm);
    } catch {
      setError(
        "No pudimos conectar con el servidor. Intentá nuevamente."
      );
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div
        role="status"
        className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#00d5d0]/20 bg-[#00d5d0]/5 p-8 text-center"
      >
        <CheckCircle2
          className="mb-5 h-14 w-14 text-[#00d5d0]"
        />

        <h3 className="text-2xl font-semibold text-white">
          ¡Solicitud enviada!
        </h3>

        <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
          Gracias por tu interés en Kivra.
          Pronto nos comunicaremos con vos para
          conocer las necesidades de tu gimnasio.
        </p>

        <button
          type="button"
          onClick={() => setSuccess(false)}
          className="mt-6 text-sm font-medium text-[#00d5d0] hover:underline"
        >
          Enviar otra consulta
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5"
      aria-busy={loading}
    >
      <div className="grid gap-5 sm:grid-cols-2">

        <div>
          <label htmlFor="contact-name" className={labelClass}>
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

        <div>
          <label htmlFor="contact-gym" className={labelClass}>
            Nombre del gimnasio *
          </label>

          <input
            id="contact-gym"
            type="text"
            autoComplete="organization"
            placeholder="Tu gimnasio"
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

        <div>
          <label htmlFor="contact-email" className={labelClass}>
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

        <div>
          <label htmlFor="contact-phone" className={labelClass}>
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

      <div>
        <label htmlFor="contact-locality" className={labelClass}>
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

      <div>
        <label htmlFor="contact-message" className={labelClass}>
          Mensaje (opcional)
        </label>

        <textarea
          id="contact-message"
          rows={4}
          maxLength={1500}
          placeholder="Contanos qué necesitás para tu gimnasio..."
          disabled={loading}
          value={form.message}
          onChange={(e) =>
            updateField("message", e.target.value)
          }
          className={`${inputClass} resize-y`}
        />

        <p className="mt-1 text-right text-xs text-slate-500">
          {form.message.length}/1500
        </p>
      </div>

      {/* Campo oculto antispam */}
      <div className="hidden" aria-hidden="true">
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

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00d5d0] px-6 py-3.5 text-sm font-semibold text-[#071320] transition hover:bg-[#00bdb9] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Enviando solicitud...
          </>
        ) : (
          <>
            Solicitar una demo
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>

      <div className="flex items-start justify-center gap-2 text-center text-xs leading-relaxed text-slate-400">
  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00d5d0]" />

  <p>
    Tus datos serán utilizados para responder tu consulta.
    Conocé nuestra{" "}
    <Link
      href="/privacidad"
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#00d5d0] hover:underline"
    >
      Política de privacidad
    </Link>.
  </p>
</div>
    </form>
  );
}