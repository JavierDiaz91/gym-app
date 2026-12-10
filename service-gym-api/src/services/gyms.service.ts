import bcrypt from "bcryptjs";
import { sql } from "../db/neon";


export interface CreateGymInput {
  name: string;
  slug: string;
  adminEmail: string;
  adminPasswordHash: string;
  adminFirstName?: string;
  adminLastName?: string;
}

export interface ScheduleRange {
  openTime: string;
  closeTime: string;
}

export interface ScheduleItem {
  dayGroup: string;
  isClosed: boolean;
  ranges: ScheduleRange[];
}

export interface HolidayItem {
  fecha: string;
  motivo: string;
}

export async function getAllGyms() {
  const result = await sql`
    SELECT 
      g.id, 
      g.name, 
      g.slug, 
      g.status, 
      g.created_at,
      COALESCE((SELECT COUNT(*)::int FROM users u WHERE u.gym_id = g.id AND u.role = 'member'), 0) AS total_members,
      COALESCE((SELECT COUNT(*)::int FROM users u WHERE u.gym_id = g.id AND u.role = 'trainer'), 0) AS total_trainers
    FROM gyms g
    ORDER BY g.created_at DESC
  `;

  return result;
}

export async function getGymById(id: number) {
  const result = await sql`
    SELECT id, name, slug, phone, address, email, status, created_at, updated_at 
    FROM gyms 
    WHERE id = ${id};
  `;

  return result[0] || null;
}

export async function createGymWithAdmin(data: CreateGymInput) {
  const name = data.name?.trim();
  const slug = data.slug?.trim().toLowerCase();
  const email = data.adminEmail?.trim().toLowerCase();
  const password = data.adminPasswordHash;

  if (!name || !slug || !email || typeof password !== "string") {
    throw new Error("Faltan datos obligatorios para crear el gimnasio.");
  }
  if (name.length > 150 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100) {
    throw new Error("Nombre o identificador del gimnasio invalido.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Correo del administrador invalido.");
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error("La contrasena debe tener entre 8 y 128 caracteres.");
  }

  // Never accept password hashes from the client: always hash the supplied password.
  const hashedPassword = await bcrypt.hash(password, 12);

  // Both inserts run inside ONE SQL statement. PostgreSQL rolls back the gym
  // insertion if the administrator insertion fails (e.g. duplicate email).
  const rows = await sql`
    WITH new_gym AS (
      INSERT INTO gyms (name, slug)
      VALUES (${name}, ${slug})
      RETURNING id, name, slug, status, created_at
    ),
    new_admin AS (
      INSERT INTO users (email, password_hash, role, gym_id)
      SELECT ${email}, ${hashedPassword}, 'admin', id
      FROM new_gym
      RETURNING id, email, role, gym_id
    )
    SELECT
      row_to_json(new_gym) AS gym,
      row_to_json(new_admin) AS admin_user
    FROM new_gym
    JOIN new_admin ON new_admin.gym_id = new_gym.id
  `;

  const created = rows[0];
  if (!created) throw new Error("No se pudo crear el gimnasio y su administrador.");
  return { gym: created.gym, adminUser: created.admin_user };
}

export async function toggleGymStatus(gymId: number, status: string) {
  const targetStatus = status === "suspended" ? "suspended" : "active";

  const [updated] = await sql`
    UPDATE gyms
    SET 
      status = ${targetStatus},
      updated_at = NOW()
    WHERE id = ${Number(gymId)}
    RETURNING id, name, slug, status, updated_at
  `;

  return updated || null;
}

export async function getGymSchedulesAndHolidays(
  gymId: number
) {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new Error("INVALID_GYM_ID");
  }

  const [data] = await sql`
    SELECT
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'day_group', s.day_group,
              'is_closed', s.is_closed,
              'open_time', TO_CHAR(s.open_time, 'HH24:MI'),
              'close_time', TO_CHAR(s.close_time, 'HH24:MI'),
              'ranges', COALESCE(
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
              )
            )
            ORDER BY CASE s.day_group
              WHEN 'lun_vie' THEN 1
              WHEN 'sabado' THEN 2
              WHEN 'domingo' THEN 3
              ELSE 4
            END
          )
          FROM public.gym_schedules s
          WHERE s.gym_id = ${gymId}
        ),
        '[]'::jsonb
      ) AS schedules,

      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', h.id,
              'fecha', TO_CHAR(h.holiday_date, 'YYYY-MM-DD'),
              'motivo', h.description
            )
            ORDER BY h.holiday_date
          )
          FROM public.gym_holidays h
          WHERE h.gym_id = ${gymId}
        ),
        '[]'::jsonb
      ) AS holidays
  `;

  return {
    schedules: data?.schedules ?? [],
    holidays: data?.holidays ?? [],
  };
}

export async function saveGymSchedulesAndHolidays(
  gymId: number,
  schedules: ScheduleItem[],
  holidays: HolidayItem[]
) {
  if (!Number.isSafeInteger(gymId) || gymId <= 0) {
    throw new Error("INVALID_GYM_ID");
  }

  await sql`
    SELECT public.kivra_save_gym_schedules(
      ${gymId}::integer,
      ${JSON.stringify(schedules)}::jsonb,
      ${JSON.stringify(holidays)}::jsonb
    )
  `;

  return { success: true };
}

export async function updateGymGeneral(
  id: number,
  data: {
    name?: string;
    phone?: string;
    address?: string;
    email?: string;
  }
) {
  const { name, phone, address, email } = data;

  const result = await sql`
    UPDATE public.gyms
    SET
      name = COALESCE(${name || null}, name),
      phone = COALESCE(${phone || null}, phone),
      address = COALESCE(${address || null}, address),
      email = COALESCE(${email || null}, email),
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING
      id,
      name,
      slug,
      logo_url,
      phone,
      address,
      email,
      status,
      created_at,
      updated_at
  `;

  return result[0] || null;
}