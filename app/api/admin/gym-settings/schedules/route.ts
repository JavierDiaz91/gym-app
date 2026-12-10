
import { NextResponse } from "next/server";
import { getSession } from "@/app/actions";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

const DAY_GROUPS = ["lun_vie", "sabado", "domingo"] as const;

const MAX_RANGES = 10;
const MAX_HOLIDAYS = 366;

interface ScheduleRange {
  openTime: string;
  closeTime: string;
}

interface Schedule {
  dayGroup: string;
  isClosed: boolean;
  ranges: ScheduleRange[];
}

interface Holiday {
  fecha: string;
  motivo: string;
}

function response(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

async function getAuthorizedGymId(): Promise<number | null> {
  const session = await getSession();

  if (
    !session ||
    session.role !== "admin" ||
    session.gymId == null ||
    !Number.isSafeInteger(session.gymId) ||
    session.gymId <= 0
  ) {
    return null;
  }

  const [gym] = await sql`
    SELECT id
    FROM public.gyms
    WHERE id = ${session.gymId}
      AND status = 'active'
  `;

  return gym ? session.gymId : null;
}

function isValidTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  );
}

function isValidDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000")
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function badRequest(error: string) {
  return response(
    {
      success: false,
      error,
    },
    400
  );
}

// Cargar horarios, rangos y feriados.
export async function GET() {
  try {
    const gymId = await getAuthorizedGymId();

    if (gymId === null) {
      return response(
        { success: false, error: "Acceso denegado." },
        403
      );
    }

    const [schedules, holidays] = await sql.transaction(
      [
        sql`
          SELECT
            s.day_group,
            s.is_closed,
            TO_CHAR(s.open_time, 'HH24:MI') AS open_time,
            TO_CHAR(s.close_time, 'HH24:MI') AS close_time,

            COALESCE(
              (
                SELECT jsonb_agg(
                  jsonb_build_object(
                    'id', r.id::text,
                    'openTime', TO_CHAR(r.open_time, 'HH24:MI'),
                    'closeTime', TO_CHAR(r.close_time, 'HH24:MI')
                  )
                  ORDER BY r.open_time, r.close_time
                )
                FROM public.gym_schedule_ranges r
                WHERE r.schedule_id = s.id
              ),
              '[]'::jsonb
            ) AS ranges

          FROM public.gym_schedules s
          WHERE s.gym_id = ${gymId}

          ORDER BY CASE s.day_group
            WHEN 'lun_vie' THEN 1
            WHEN 'sabado' THEN 2
            WHEN 'domingo' THEN 3
            ELSE 4
          END
        `,

        sql`
          SELECT
            id,
            TO_CHAR(holiday_date, 'YYYY-MM-DD') AS fecha,
            description AS motivo
          FROM public.gym_holidays
          WHERE gym_id = ${gymId}
          ORDER BY holiday_date ASC
        `,
      ],
      {
        isolationLevel: "RepeatableRead",
      }
    );

    return response({
      success: true,
      data: {
        schedules,
        holidays,
      },
    });

  } catch (error) {
    console.error("[gym-settings/schedules][GET]", error);

    return response(
      {
        success: false,
        error: "No se pudieron cargar los horarios y feriados.",
      },
      500
    );
  }
}

// Guardar horarios multiples y feriados de forma atomica.
export async function POST(request: Request) {
  try {
    const gymId = await getAuthorizedGymId();

    if (gymId === null) {
      return response(
        { success: false, error: "Acceso denegado." },
        403
      );
    }

    // Validar el origen de la solicitud.
    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return response(
        { success: false, error: "Origen inválido." },
        403
      );
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      !Array.isArray(body.schedules) ||
      body.schedules.length !== DAY_GROUPS.length ||
      !Array.isArray(body.holidays) ||
      body.holidays.length > MAX_HOLIDAYS
    ) {
      return badRequest(
        "El formato de horarios o feriados es inválido."
      );
    }

    const schedules: Schedule[] = [];
    const holidays: Holiday[] = [];

    const usedGroups = new Set<string>();
    const usedDates = new Set<string>();

    // 1. Validar grupos de horarios.
    for (const item of body.schedules) {
      if (
        !item ||
        !DAY_GROUPS.some((group) => group === item.dayGroup) ||
        typeof item.isClosed !== "boolean" ||
        usedGroups.has(item.dayGroup)
      ) {
        return badRequest(
          "Los grupos de horarios son inválidos o están repetidos."
        );
      }

      usedGroups.add(item.dayGroup);

      // Rechazar solicitudes con el formato antiguo.
      if (!Array.isArray(item.ranges)) {
        return badRequest(
          "El formato de rangos es inválido. Actualizá la página."
        );
      }

      // Un grupo cerrado no debe contener rangos.
      if (item.isClosed) {
        if (item.ranges.length !== 0) {
          return badRequest(
            "Un día cerrado no puede contener horarios."
          );
        }

        schedules.push({
          dayGroup: item.dayGroup,
          isClosed: true,
          ranges: [],
        });

        continue;
      }

      if (
        item.ranges.length < 1 ||
        item.ranges.length > MAX_RANGES
      ) {
        return badRequest(
          `Ingresá entre 1 y ${MAX_RANGES} rangos por grupo de días.`
        );
      }

      const ranges: ScheduleRange[] = [];

      // 2. Validar cada rango.
      for (const range of item.ranges) {
        if (
          !range ||
          !isValidTime(range.openTime) ||
          !isValidTime(range.closeTime)
        ) {
          return badRequest(
            "Ingresá horarios de apertura y cierre válidos."
          );
        }

        if (range.openTime >= range.closeTime) {
          return badRequest(
            "La hora de cierre debe ser posterior a la hora de apertura."
          );
        }

        ranges.push({
          openTime: range.openTime,
          closeTime: range.closeTime,
        });
      }

      // Ordenar cronologicamente.
      ranges.sort((a, b) =>
        a.openTime.localeCompare(b.openTime)
      );

      // 3. Rechazar rangos superpuestos o duplicados.
      for (let index = 1; index < ranges.length; index++) {
        const previous = ranges[index - 1];
        const current = ranges[index];

        if (current.openTime < previous.closeTime) {
          return badRequest(
            "Los rangos horarios no pueden superponerse."
          );
        }
      }

      schedules.push({
        dayGroup: item.dayGroup,
        isClosed: false,
        ranges,
      });
    }

    // 4. Validar feriados y cierres especiales.
    for (const item of body.holidays) {
      if (
        !item ||
        !isValidDate(item.fecha) ||
        typeof item.motivo !== "string"
      ) {
        return badRequest(
          "Ingresá una fecha y un motivo válidos."
        );
      }

      const motivo = item.motivo.trim();

      if (!motivo || motivo.length > 255) {
        return badRequest(
          "El motivo debe tener entre 1 y 255 caracteres."
        );
      }

      if (usedDates.has(item.fecha)) {
        return badRequest(
          `La fecha ${item.fecha} está repetida.`
        );
      }

      usedDates.add(item.fecha);

      holidays.push({
        fecha: item.fecha,
        motivo,
      });
    }

    // 5. Guardar mediante la funcion centralizada.
    // PostgreSQL valida nuevamente los datos, bloquea
    // el gimnasio y ejecuta todos los cambios atomicamente.
    await sql`
      SELECT public.kivra_save_gym_schedules(
        ${gymId}::integer,
        ${JSON.stringify(schedules)}::jsonb,
        ${JSON.stringify(holidays)}::jsonb
      )
    `;

    return response({
      success: true,
      message: "Horarios y feriados guardados correctamente.",
    });

  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "GYM_NOT_ACTIVE") {
      return response(
        {
          success: false,
          error: "El gimnasio no se encuentra activo.",
        },
        403
      );
    }

    const validationErrors: Record<string, string> = {
      INVALID_GYM_ID: "Identificador de gimnasio inválido.",
      INVALID_SCHEDULES: "Horarios inválidos.",
      INVALID_SCHEDULE_COUNT: "Deben informarse los tres grupos de días.",
      INVALID_SCHEDULE: "Horario inválido.",
      INVALID_DAY_GROUP: "Grupo de días inválido.",
      DUPLICATE_DAY_GROUP: "Hay grupos de días repetidos.",
      INVALID_CLOSED_STATUS: "Estado de apertura inválido.",
      INVALID_RANGES: "Formato de rangos inválido.",
      CLOSED_DAY_WITH_RANGES: "Un día cerrado no puede tener horarios.",
      INVALID_RANGE_COUNT: "Ingresá entre 1 y 10 rangos por grupo.",
      INVALID_RANGE_TIME: "Formato de hora inválido.",
      INVALID_RANGE_ORDER: "El cierre debe ser posterior a la apertura.",
      OVERLAPPING_RANGES: "Los rangos horarios no pueden superponerse.",
      INVALID_HOLIDAYS: "Feriados inválidos.",
      TOO_MANY_HOLIDAYS: "Se permiten hasta 366 feriados.",
      INVALID_HOLIDAY: "Fecha o motivo inválido.",
      INVALID_HOLIDAY_DATE: "Fecha de feriado inválida.",
      INVALID_HOLIDAY_REASON: "El motivo debe tener entre 1 y 255 caracteres.",
      DUPLICATE_HOLIDAY: "Hay fechas de feriados repetidas.",
    };

    if (
      Object.prototype.hasOwnProperty.call(
        validationErrors,
        message
      )
    ) {
      return badRequest(validationErrors[message]);
    }

    const code = (error as { code?: string } | null)?.code;

    if (code === "22007" || code === "22008") {
      return badRequest("La fecha ingresada no es válida.");
    }

    console.error("[gym-settings/schedules][POST]", error);

    return response(
      {
        success: false,
        error: "No se pudieron guardar los horarios y feriados.",
      },
      500
    );
  }
}
