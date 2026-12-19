"use server";

import {
  getMercadoPagoOAuthConfig,
  isValidMercadoPagoAuthorizationUrl,
  MP_OAUTH_COOKIE_NAME,
  MP_OAUTH_COOKIE_MAX_AGE,
} from "@/lib/mercadopago-oauth-config";

import { sql } from "@/lib/db";
import { revalidateTag, revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { auditSecurity } from "@/lib/security-audit";
import { verifySecondFactor } from "@/lib/superadmin-totp-store";
import {
  checkLoginRateLimit,
  releaseLoginAttempt,
} from "@/lib/login-rate-limit";
import { Member } from "./types/member";
import { AttendanceStat } from "./types/attendance";
import { TrainerMember } from "./types/trainer";
import { MemberRoutine } from "@/app/types/routine";
import { createSessionToken, sessionCookieOptions, verifySessionToken } from "@/lib/session";
import { parseMemberQr } from "@/lib/member-qr";
import {
  validateMemberProfile,
  type MemberProfileInput,
} from "@/lib/validation/member-profile";

// INTERFACES LOCALES
interface RoutineExercise {
  id: number;
  name: string;
  day: number;
  sets: number;
  reps: number;
}

// ==================== AUTH ACTIONS ====================


// Validación centralizada de cupos SaaS. El plan vigente es plan_id;
// pending_plan_id no se aplica hasta la renovación efectiva.
async function checkSaaSCapacity(gymId: number, resource: "members" | "trainers") {
  const [gym] = await sql`
    SELECT status FROM gyms WHERE id = ${gymId}
  `;
  if (!gym || gym.status !== "active") {
    return "El gimnasio no está activo. Contactá al administrador de Kivra.";
  }

  const [subscription] = await sql`
    SELECT s.status, s.current_period_end, p.max_members, p.max_trainers
    FROM gym_saas_subscriptions s
    JOIN saas_plans p ON p.id = s.plan_id
    WHERE s.gym_id = ${gymId}
    ORDER BY s.id DESC
    LIMIT 1
  `;
  if (!subscription || subscription.status !== "active") {
    return "El gimnasio no tiene una suscripción SaaS activa.";
  }
  if (subscription.current_period_end &&
      String(subscription.current_period_end).slice(0, 10) < new Date().toISOString().slice(0, 10)) {
    return "El período SaaS está vencido. Contactá al administrador de Kivra.";
  }

  const limit = resource === "members" ? subscription.max_members : subscription.max_trainers;
  if (limit == null) return null; // Sin límite configurado
  const [usage] = resource === "members"
    ? await sql`SELECT COUNT(*)::int AS total FROM members WHERE gym_id = ${gymId}`
    : await sql`SELECT COUNT(*)::int AS total FROM trainers WHERE gym_id = ${gymId}`;
  if (Number(usage.total) >= Number(limit)) {
    return `Alcanzaste el límite de ${limit} ${resource === "members" ? "alumnos" : "entrenadores"} de tu plan SaaS.`;
  }
  return null;
}

export async function registerUser(formData: FormData) {
  try {
    const emailRaw = formData.get("email");
    const password = formData.get("password");
    const nameRaw = formData.get("name");
    const phoneRaw = formData.get("phone");
    const gymIdRaw = formData.get("gym_id");

    if (typeof emailRaw !== "string" || typeof password !== "string" ||
        typeof nameRaw !== "string" || typeof gymIdRaw !== "string") {
      return { error: "Todos los campos son requeridos" };
    }

    const email = emailRaw.trim().toLowerCase();
    const name = nameRaw.trim();
    const phone = typeof phoneRaw === "string" ? phoneRaw.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        !name || name.length > 150 || password.length < 8 || password.length > 128) {
      return { error: "Revisá el nombre, correo y contraseña (mínimo 8 caracteres)." };
    }
    if (!/^[1-9]\d*$/.test(gymIdRaw) || !Number.isSafeInteger(Number(gymIdRaw))) {
      return { error: "Gimnasio inválido. Escaneá nuevamente el QR." };
    }
    const gymId = Number(gymIdRaw);
    const parts = name.split(/\s+/);
    const firstName = parts[0];
    const lastName = parts.slice(1).join(" ");
    const hashedPassword = await bcrypt.hash(password, 12);

    // La función PostgreSQL ejecuta todo en una transacción implícita.
    // Si falla la creación o vinculación del socio, revierte también el usuario.
    // Requiere aplicar database/migrations/20261013_register_gym_member.sql.
    await sql`
      SELECT user_id, member_id
      FROM public.register_gym_member(
        ${gymId},
        ${email},
        ${hashedPassword},
        ${firstName},
        ${lastName},
        ${phone}
      )
    `;
    return { success: true };
  } catch (error: any) {
    if (error?.code === "42883") {
      console.error("Falta aplicar la migración database/migrations/20261013_register_gym_member.sql en Neon.");
      return { error: "El registro por QR aún no está configurado. Contactá al administrador del gimnasio." };
    }
    if (error?.code === "P0001") {
      const message = String(error?.message || "");
      if (message.includes("correo ya tiene una cuenta")) {
        return { error: "Este correo ya está registrado. Iniciá sesión o contactá al gimnasio." };
      }
      if (message.includes("ficha ya está vinculada")) {
        return { error: "Este alumno ya tiene una cuenta vinculada. Iniciá sesión o contactá al gimnasio." };
      }
      if (message.includes("límite de alumnos")) {
        return { error: "El gimnasio alcanzó el límite de alumnos de su plan SaaS." };
      }
      if (message.includes("suscripción SaaS vigente")) {
        return { error: "El gimnasio no tiene una suscripción SaaS vigente." };
      }
      if (message.includes("gimnasio no está disponible")) {
        return { error: "El gimnasio no está disponible para registros." };
      }
      return { error: "No se pudo completar el registro. Contactá al gimnasio." };
    }
    if (error?.code === "23505") {
      return { error: "El correo o la ficha ya están registrados. Iniciá sesión o contactá al gimnasio." };
    }
    console.error("Registration error:", error);
    return { error: "Error al registrar usuario" };
  }
}


export async function loginUser(formData: FormData) {
  try {
    const rawEmail = formData.get("email");
    const password = formData.get("password");

    // Validar los tipos de datos recibidos
    if (
      typeof rawEmail !== "string" ||
      typeof password !== "string"
    ) {
      return { error: "Credenciales inválidas" };
    }

    // Normalizar el correo electrónico
    const email = rawEmail.trim().toLowerCase();

    // Validar longitud de las credenciales
    if (
      !email ||
      email.length > 254 ||
      !password ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return { error: "Credenciales inválidas" };
    }

    // Protección contra fuerza bruta
    const rateLimit = await checkLoginRateLimit(email);

    if (!rateLimit.allowed) {
      return {
        error: "Demasiados intentos. Volvé a intentar más tarde.",
      };
    }

    // Buscar usuario
    const users = await sql`
      SELECT
        id,
        email,
        password_hash,
        role,
        gym_id,
        session_version
      FROM public.users
      WHERE email = ${email}
      AND (
  role <> 'trainer'
  OR EXISTS (
    SELECT 1
    FROM public.trainers t
    WHERE t.user_id = users.id
      AND t.gym_id = users.gym_id
      AND t.is_active = true
  )
)
      LIMIT 1
    `;

    if (users.length === 0) {
      return { error: "Credenciales inválidas" };
    }

    const user = users[0];

    // Verificar contraseña mediante bcrypt
const validPassword = await bcrypt.compare(
  password,
  user.password_hash
);

if (!validPassword) {
  if (
    user.role === "superadmin" &&
    user.gym_id == null
  ) {
    await auditSecurity(
      Number(user.id),
      "login",
      "failure"
    );
  }

  return { error: "Credenciales inválidas" };
}

// Liberar el intento cuando la contraseña es correcta.
await releaseLoginAttempt(
  rateLimit.accountHash,
  rateLimit.windowId
);

    // Preparar los datos de sesión
    const sessionData = {
      id: Number(user.id),
      email: String(user.email),
      role: user.role,
      gymId:
        user.gym_id == null
          ? null
          : Number(user.gym_id),
    };

    const sessionVersion = Number(user.session_version);

    // Validar versión de sesión y rol
    if (
      !Number.isSafeInteger(sessionVersion) ||
      sessionVersion < 0 ||
      !["superadmin", "admin", "trainer", "member"].includes(
        user.role
      )
    ) {
      return { error: "Credenciales inválidas" };
    }

    // Validar asociación del usuario con el gimnasio
    if (
      (user.role === "superadmin" &&
        sessionData.gymId !== null) ||
      (user.role !== "superadmin" &&
        sessionData.gymId === null)
    ) {
      return { error: "Credenciales inválidas" };
    }

    // Preservar la autenticación de doble factor del SuperAdmin
    if (user.role === "superadmin") {
      const [factor] = await sql`
        SELECT user_id
        FROM public.superadmin_totp
        WHERE user_id = ${user.id}
          AND enabled_at IS NOT NULL
      `;

      if (factor) {
        const code = formData.get("totp");

        if (
          typeof code !== "string" ||
          !code.trim()
        ) {
          return {
            error: "Ingresá el segundo factor.",
            requiresTotp: true,
          };
        }

        if (
          code.length > 64 ||
          !(await verifySecondFactor(
            Number(user.id),
            code.trim()
          ))
        ) {
          await auditSecurity(
            Number(user.id),
            "totp_login",
            "failure"
          );

          return {
            error: "Código inválido o acceso temporalmente bloqueado.",
            requiresTotp: true,
          };
        }

        await auditSecurity(
          Number(user.id),
          "totp_login",
          "success"
        );
      }
    }

    // Confirmar que la cuenta no cambió durante la autenticación
    const [current] = await sql`
      SELECT id
      FROM public.users
      WHERE id = ${user.id}
        AND session_version = ${sessionVersion}
        AND (
  role <> 'trainer'
  OR EXISTS (
    SELECT 1
    FROM public.trainers t
    WHERE t.user_id = users.id
      AND t.gym_id = users.gym_id
      AND t.is_active = true
  )
)
        AND password_hash = ${user.password_hash}
        AND role = ${user.role}
        AND gym_id IS NOT DISTINCT FROM ${sessionData.gymId}::integer
    `;

    if (!current) {
      return {
        error: "Volvé a iniciar sesión.",
      };
    }

    // Emitir sesiones versionadas para todos los roles
    const token = await createSessionToken({
      ...sessionData,
      sessionVersion,
    });

    // Establecer cookie segura de sesión
    const cookieStore = await cookies();

    cookieStore.set(
      "session",
      token,
      sessionCookieOptions
    );

    // Registrar acceso exitoso del SuperAdmin
    if (user.role === "superadmin") {
      await auditSecurity(
        Number(user.id),
        "login",
        "success"
      );
    }

    return {
      success: true,
      user: sessionData,
    };

  } catch (error) {
    console.error("Login error:", error);

    return {
      error: "Error al iniciar sesión",
    };
  }
}


export async function logoutUser() {
  const cookieStore = await cookies();
  cookieStore.delete("session");
  return { success: true };
}


export async function getSession() {
  const cookieStore = await cookies();
  const session = cookieStore.get("session");

  if (!session) return null;

  const payload = await verifySessionToken(session.value);

  if (!payload) return null;

  // Validar la sesión contra los datos actuales del usuario
  const [user] = await sql`
    SELECT id
    FROM public.users
    WHERE id = ${payload.id}
      AND role = ${payload.role}
      AND gym_id IS NOT DISTINCT FROM ${payload.gymId}::integer
      AND session_version = ${payload.sessionVersion}
      AND (
  role <> 'trainer'
  OR EXISTS (
    SELECT 1
    FROM public.trainers t
    WHERE t.user_id = users.id
      AND t.gym_id = users.gym_id
      AND t.is_active = true
  )
)
  `;

  if (!user) return null;

  return payload;
}


async function requireTenantSession() {
  const session = await getSession();

  if (!session || session.gymId == null) {
    throw new Error("Sesión inválida o sin gimnasio asociado.");
  }

  const [gym] = await sql`
    SELECT id, status
    FROM public.gyms
    WHERE id = ${session.gymId}
    LIMIT 1
  `;

  if (!gym) {
    throw new Error("El gimnasio asociado no existe.");
  }

  if (gym.status !== "active") {
    throw new Error(
      "El gimnasio se encuentra suspendido. No se pueden realizar operaciones."
    );
  }

  return { ...session, gymId: session.gymId };
}

async function requireModuleAccess(
  session: {
    gymId: number | string | null;
    role: string;
  },
  moduleCode: string
) {
  if (session.gymId == null) {
    throw new Error("No autorizado: gimnasio requerido");
  }

  const [access] = await sql`
    SELECT
      g.status AS gym_status,
      public.kivra_gym_module_enabled(
        g.id,
        ${moduleCode}::text,
        ${session.role}::text
      ) AS enabled
    FROM public.gyms g
    WHERE g.id = ${session.gymId}::integer
    LIMIT 1
  `;

  if (!access || access.gym_status !== "active") {
    throw new Error(
      "El gimnasio no está habilitado para realizar operaciones."
    );
  }

  if (access.enabled !== true) {
    throw new Error("El módulo no está habilitado");
  }
}

async function requireGymAdminSession() {
  const session = await requireTenantSession();
  if (session.role !== "admin") {
    throw new Error("No tenés permisos de administrador para esta operación.");
  }
  return session;
}

// ==================== MEMBER ACTIONS ====================

export async function getMembers(query: string = ""): Promise<Member[]> {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");
    const searchTerm = `%${query.trim()}%`;

    const members = await sql`
      SELECT
    m.id,
    m.user_id,
    m.gym_id,
    m.trainer_id,
    m.first_name,
    m.last_name,
    m.email,
    m.phone,
    m.status,
    m.created_at,
    m.updated_at,
    m.join_date,
        mp.name AS plan_name,
        s.status AS subscription_status,
        s.payment_status AS subscription_payment_status,
        s.start_date AS subscription_start,
        s.end_date AS subscription_end,
        prior_period.period AS previous_membership,
        upcoming.period AS upcoming_membership
      FROM members m
      LEFT JOIN LATERAL (
        SELECT sub.plan_id, sub.status, sub.payment_status, sub.start_date, sub.end_date
        FROM subscriptions sub
        WHERE sub.member_id = m.id
          AND sub.start_date <= public.kivra_today()
          AND sub.end_date > public.kivra_today()
          AND sub.status IN ('active', 'scheduled')
        ORDER BY CASE WHEN sub.payment_status = 'paid' THEN 0 ELSE 1 END,
                 sub.start_date DESC, sub.id DESC
        LIMIT 1
      ) s ON TRUE
      LEFT JOIN membership_plans mp
        ON s.plan_id = mp.id AND mp.gym_id = m.gym_id
      LEFT JOIN LATERAL (
        SELECT json_build_object(
          'plan_name', p.name, 'payment_status', sub.payment_status,
          'start_date', sub.start_date, 'end_date', sub.end_date
        ) AS period
        FROM subscriptions sub
        JOIN membership_plans p ON p.id = sub.plan_id AND p.gym_id = m.gym_id
        WHERE sub.member_id = m.id
          AND sub.status IN ('active', 'scheduled', 'expired')
          AND sub.end_date <= public.kivra_today()
        ORDER BY sub.end_date DESC, sub.id DESC
        LIMIT 1
      ) prior_period ON TRUE
      LEFT JOIN LATERAL (
        SELECT json_build_object(
          'plan_name', p.name, 'payment_status', sub.payment_status,
          'start_date', sub.start_date, 'end_date', sub.end_date
        ) AS period
        FROM subscriptions sub
        JOIN membership_plans p ON p.id = sub.plan_id AND p.gym_id = m.gym_id
        WHERE sub.member_id = m.id
          AND sub.status IN ('active', 'scheduled')
          AND sub.start_date > public.kivra_today()
          AND sub.end_date > public.kivra_today()
        ORDER BY sub.start_date ASC, sub.id ASC
        LIMIT 1
      ) upcoming ON TRUE
      WHERE m.gym_id = ${session.gymId}
        AND (
          ${query === ''} OR
          m.first_name ILIKE ${searchTerm} OR
          m.last_name ILIKE ${searchTerm} OR
          m.email ILIKE ${searchTerm}
        )
      ORDER BY m.created_at DESC
    `;

    return members as Member[];
  } catch (error) {
    console.error("Error fetching members:", error);
    return [];
  }
}

export async function getMemberById(id: number): Promise<Member | null> {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");

    const members = await sql`
      SELECT
        m.*,
        mp.name AS plan_name,
        s.status AS subscription_status,
        s.payment_status AS subscription_payment_status,
        s.start_date AS subscription_start,
        s.end_date AS subscription_end,
        prior_period.period AS previous_membership,
        upcoming.period AS upcoming_membership
      FROM members m
      LEFT JOIN LATERAL (
        SELECT sub.plan_id, sub.status, sub.payment_status, sub.start_date, sub.end_date
        FROM subscriptions sub
        WHERE sub.member_id = m.id
          AND sub.start_date <= public.kivra_today()
          AND sub.end_date > public.kivra_today()
          AND sub.status IN ('active', 'scheduled')
        ORDER BY CASE WHEN sub.payment_status = 'paid' THEN 0 ELSE 1 END,
                 sub.start_date DESC, sub.id DESC
        LIMIT 1
      ) s ON TRUE
      LEFT JOIN membership_plans mp
        ON s.plan_id = mp.id AND mp.gym_id = m.gym_id
      LEFT JOIN LATERAL (
        SELECT json_build_object(
          'plan_name', p.name, 'payment_status', sub.payment_status,
          'start_date', sub.start_date, 'end_date', sub.end_date
        ) AS period
        FROM subscriptions sub
        JOIN membership_plans p ON p.id = sub.plan_id AND p.gym_id = m.gym_id
        WHERE sub.member_id = m.id
          AND sub.status IN ('active', 'scheduled', 'expired')
          AND sub.end_date <= public.kivra_today()
        ORDER BY sub.end_date DESC, sub.id DESC
        LIMIT 1
      ) prior_period ON TRUE
      LEFT JOIN LATERAL (
        SELECT json_build_object(
          'plan_name', p.name, 'payment_status', sub.payment_status,
          'start_date', sub.start_date, 'end_date', sub.end_date
        ) AS period
        FROM subscriptions sub
        JOIN membership_plans p ON p.id = sub.plan_id AND p.gym_id = m.gym_id
        WHERE sub.member_id = m.id
          AND sub.status IN ('active', 'scheduled')
          AND sub.start_date > public.kivra_today()
          AND sub.end_date > public.kivra_today()
        ORDER BY sub.start_date ASC, sub.id ASC
        LIMIT 1
      ) upcoming ON TRUE
      WHERE m.id = ${id}
        AND m.gym_id = ${session.gymId}
    `;

    return (members[0] as Member) ?? null;
  } catch (error) {
    console.error("Error fetching member:", error);
    return null;
  }
}

export async function createMember(formData: FormData) {
  const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");
  const gymId = session.gymId;
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim();
  const emergencyContact = String(formData.get("emergencyContact") ?? "").trim();
  const planIdRaw = String(formData.get("planId") ?? "").trim();

  if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Completá nombre, apellido y un correo válido." };
  }
  if (planIdRaw && (!/^[1-9]\d*$/.test(planIdRaw) || !Number.isSafeInteger(Number(planIdRaw)))) {
    return { error: "El plan de membresía no es válido." };
  }

  try {
    // Misma fila de gimnasio bloqueada que register_gym_member: evita exceder cupos
    // ante altas administrativas y QR concurrentes, y revierte todo ante fallos.
    await sql`
      SELECT public.create_gym_member_admin(
        ${gymId}, ${firstName}, ${lastName}, ${email},
        ${phone}, ${emergencyContact},
        ${planIdRaw ? Number(planIdRaw) : null}
      ) AS member_id
    `;
    revalidateTag("members", "max");
    return { success: true };
  } catch (error: any) {
    if (error?.code === "P0001" || error?.code === "23505") {
      const message = String(error?.message ?? "");
      if (message.includes("límite de alumnos")) {
        return { error: "Alcanzaste el límite de alumnos de tu plan SaaS." };
      }
      if (message.includes("Ya existe un socio") || error?.code === "23505") {
        return { error: "Ya existe un socio registrado con este correo electrónico." };
      }
      if (message.includes("plan de membresía")) {
        return { error: "El plan seleccionado no pertenece a tu gimnasio." };
      }
      if (message.includes("suscripción SaaS vigente")) {
        return { error: "El gimnasio no tiene una suscripción SaaS vigente." };
      }
    }
    console.error("Error creating member:", error);
    return { error: "Error al crear miembro." };
  }
}

//Actualizar miembro
export async function updateMember(id: number, formData: FormData) {
  const firstName = formData.get("firstName") as string;
  const lastName = formData.get("lastName") as string;
  const emailRaw = formData.get("email") as string;
  const phone = formData.get("phone") as string;
  const status = formData.get("status") as string;

  // 1. Normalizar email
  const email = emailRaw ? emailRaw.trim().toLowerCase() : "";

  if (!email) {
    return { error: "El email no puede estar vacío" };
  }

  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");

    // 2. Actualizar únicamente dentro del gimnasio autenticado
    const [updatedMember] = await sql`
      UPDATE members
      SET first_name = ${firstName},
          last_name = ${lastName},
          email = ${email},
          phone = ${phone || null},
          status = ${status || "active"}
      WHERE id = ${id}
        AND gym_id = ${session.gymId}
      RETURNING user_id
    `;

    if (!updatedMember) {
      return { error: "Miembro no encontrado." };
    }

    // 3. Sincronizar email en 'users' si el socio ya tiene credenciales creadas
    if (updatedMember?.user_id) {
      await sql`
        UPDATE users
        SET email = ${email}, updated_at = NOW()
        WHERE id = ${updatedMember.user_id}
          AND gym_id = ${session.gymId}
      `;
    }

    revalidateTag("members", "max");
    return { success: true };
  } catch (error) {
    console.error("Error updating member:", error);
    return { error: "Error al actualizar miembro" };
  }
}

//Eliminar miembro
export async function deleteMember(id: number) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");

    const [member] = await sql`
      SELECT user_id
      FROM members
      WHERE id = ${id}
        AND gym_id = ${session.gymId}
    `;

    if (!member) {
      return { error: "Miembro no encontrado." };
    }

    await sql`
      DELETE FROM members
      WHERE id = ${id}
        AND gym_id = ${session.gymId}
    `;

    if (member.user_id) {
      await sql`
        DELETE FROM users
        WHERE id = ${member.user_id}
          AND gym_id = ${session.gymId}
      `;
    }

    revalidateTag("members", "max");
    return { success: true };
  } catch (error) {
    console.error("Error deleting member:", error);
    return { error: "Error al eliminar miembro. Verifica que no tenga pagos o asistencias registradas." };
  }
}

// ==================== MEMBERSHIP PLANS ====================

export async function getMembershipPlans() {
  try {
    const session = await requireTenantSession();

    const plans = await sql`
      SELECT * FROM membership_plans
      WHERE is_active = true
        AND gym_id = ${session.gymId}
      ORDER BY price ASC
    `;
    return plans;
  } catch (error) {
    console.error("Error fetching plans:", error);
    return [];
  }
}

export async function createSubscription(memberId: number, planId: number) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "memberships");

    const [member] = await sql`
      SELECT id
      FROM members
      WHERE id = ${memberId}
        AND gym_id = ${session.gymId}
    `;

    if (!member) return { error: "Miembro no encontrado" };

    // Scheduling is atomic in PostgreSQL and preserves membership history.
    await sql`
      SELECT * FROM public.renew_gym_membership(
        ${session.gymId}, ${memberId}, ${planId}, 'pending', 0
      )
    `;

    revalidateTag("members", "max");
    revalidateTag("subscriptions", "max");
    return { success: true };
  } catch (error) {
    console.error("Error creating subscription:", error);
    return { error: "Error al crear suscripcion" };
  }
}

// ==================== CLASSES ====================

export async function getClasses() {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "classes");

    const classes = await sql`
      SELECT
        c.*,
        t.first_name AS trainer_first_name,
        t.last_name AS trainer_last_name
      FROM classes c
      JOIN trainers t ON c.trainer_id = t.id
      WHERE c.is_active = true
        AND t.gym_id = ${session.gymId}
      ORDER BY c.name
    `;

    return classes;
  } catch (error) {
    console.error("Error fetching classes:", error);
    return [];
  }
}

export async function getClassSchedule() {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "classes");

    const schedule = await sql`
      SELECT
        cs.*,
        c.name AS class_name,
        c.description,
        c.duration_minutes,
        t.first_name AS trainer_first_name,
        t.last_name AS trainer_last_name,
        (
          SELECT COUNT(*)
          FROM class_bookings cb
          WHERE cb.schedule_id = cs.id
            AND cb.status = 'booked'
        ) AS booked_count
      FROM class_schedule cs
      JOIN classes c ON cs.class_id = c.id
      JOIN trainers t ON COALESCE(cs.trainer_id, c.trainer_id) = t.id
      WHERE cs.start_time >= NOW()
        AND t.gym_id = ${session.gymId}
      ORDER BY cs.start_time ASC
      LIMIT 20
    `;

    return schedule;
  } catch (error) {
    console.error("Error fetching schedule:", error);
    return [];
  }
}

export async function bookClass(_memberId: number, _scheduleId: number) {
  // Legacy undated booking is disabled; use the authenticated dated booking flow.
  return { error: "Usá el calendario de clases para reservar con fecha." };
}

// ==================== TRAINERS ====================

export async function getTrainers() {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "trainers");

    const trainers = await sql`
      SELECT
        t.id,
        t.first_name,
        t.last_name,
        u.email,
        t.specialization,
        t.bio,
        t.is_active
      FROM trainers t
      JOIN users u ON t.user_id = u.id
      WHERE t.gym_id = ${session.gymId}
      ORDER BY t.first_name ASC
    `;

    return trainers.map((trainer: any) => ({
      id: Number(trainer.id),
      first_name: trainer.first_name || "Sin nombre",
      last_name: trainer.last_name || "",
      email: trainer.email || "",
      specialization: trainer.specialization || undefined,
      bio: trainer.bio || undefined,
      is_active:
        trainer.is_active === null || trainer.is_active === undefined
          ? true
          : Boolean(trainer.is_active),
    }));
  } catch (error) {
    console.error("Error fetching trainers:", error);
    return [];
  }
}

// ==================== TRAINER ↔ MEMBERS ====================

export async function assignMemberToTrainer(email: string, _sessionUserId: number | string) {
  try {
    const session = await requireTenantSession();
    if (session.role !== "trainer") return { error: "Sin permisos" };
    await requireModuleAccess(session, "members");
    const cleanEmail = email.trim().toLowerCase();

    // 1. Buscamos el ID y el gym_id del entrenador
    const trainerResult = await sql`
      SELECT id, gym_id FROM trainers WHERE user_id = ${session.id} AND gym_id = ${session.gymId} AND is_active = true LIMIT 1
    `;

    if (trainerResult.length === 0) {
      return { error: "No se encontró un perfil de entrenador asociado a tu usuario." };
    }

    const { id: trainerId, gym_id: trainerGymId } = trainerResult[0];

    // 2. Buscamos el usuario por email Y validamos que sea de su mismo gym
    const userResult = await sql`
      SELECT id FROM users
      WHERE LOWER(email) = ${cleanEmail}
        AND gym_id = ${trainerGymId} AND role = 'member'
      LIMIT 1
    `;

    if (userResult.length === 0) {
      return { error: "No se encontró ningún alumno registrado en tu gimnasio con ese correo." };
    }

    const userId = userResult[0].id;

    // 3. Verificamos si el alumno ya existe en la tabla members
    const memberResult = await sql`
      SELECT id FROM members WHERE user_id = ${userId} AND gym_id = ${session.gymId} LIMIT 1
    `;

    if (memberResult.length === 0) {
      // Si el usuario existe pero no tiene fila en 'members', la creamos
      await sql`
        INSERT INTO members (user_id, gym_id, trainer_id, first_name, last_name)
        VALUES (${userId}, ${session.gymId}, ${trainerId}, 'Alumno', 'Registrado')
      `;
    } else {
      // Si ya existe en 'members', actualizamos el trainer_id
      await sql`
        UPDATE members
        SET
          trainer_id = ${trainerId},
          routine_id = NULL
        WHERE user_id = ${userId} AND gym_id = ${session.gymId}
      `;
    }

    revalidatePath("/trainer/alumnos");
    return { success: true };
  } catch (error) {
    console.error("Error al vincular alumno:", error);
    return { error: "Ocurrió un error al vincular el alumno." };
  }
}
export async function getTrainerProfile(trainerId: number) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "trainers");

    if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
      return {
        success: false,
        error: "Entrenador inválido."
      };
    }

    const [trainer] = await sql`
      SELECT
        t.id,
        t.first_name,
        t.last_name,
        u.email,
        t.specialization,
        t.bio,
        t.is_active,
        t.created_at,

        permissions.can_view_members,
        permissions.can_view_classes,

        CASE
          WHEN permissions.can_view_members IS TRUE THEN (
            SELECT COUNT(*)::integer
            FROM public.members m
            WHERE m.trainer_id = t.id
              AND m.gym_id = t.gym_id
          )
          ELSE NULL
        END AS total_members,

        CASE
          WHEN permissions.can_view_classes IS TRUE THEN (
            SELECT COUNT(*)::integer
            FROM public.classes c
            WHERE c.trainer_id = t.id
              AND c.is_active = true
          )
          ELSE NULL
        END AS active_classes

      FROM public.trainers t

      JOIN public.users u
        ON u.id = t.user_id
        AND u.gym_id = t.gym_id
        AND u.role = 'trainer'

      CROSS JOIN LATERAL (
        SELECT
          public.kivra_gym_module_enabled(
            t.gym_id,
            'members'::text,
            ${session.role}::text
          ) AS can_view_members,

          public.kivra_gym_module_enabled(
            t.gym_id,
            'classes'::text,
            ${session.role}::text
          ) AS can_view_classes
      ) permissions

      WHERE t.id = ${trainerId}
        AND t.gym_id = ${session.gymId}

      LIMIT 1
    `;

    if (!trainer) {
      return {
        success: false,
        error: "Entrenador no encontrado."
      };
    }

    return {
      success: true,
      trainer: {
        id: Number(trainer.id),
        first_name: String(trainer.first_name),
        last_name: String(trainer.last_name),
        email: String(trainer.email),
        specialization: trainer.specialization ?? "",
        bio: trainer.bio ?? "",
        is_active: trainer.is_active === true,
        created_at: trainer.created_at,

        can_view_members:
          trainer.can_view_members === true,

        can_view_classes:
          trainer.can_view_classes === true,

        total_members:
          trainer.can_view_members === true
            ? Number(trainer.total_members)
            : null,

        active_classes:
          trainer.can_view_classes === true
            ? Number(trainer.active_classes)
            : null
      }
    };
  } catch (error) {
    console.error(
      "Error al obtener perfil del entrenador:",
      error
    );

    return {
      success: false,
      error: "No se pudo obtener el perfil del entrenador."
    };
  }
}

export async function updateTrainer(
  trainerId: number,
  formData: FormData
) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "trainers");

    if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
      return { success: false, error: "Entrenador inválido." };
    }

    const firstName = String(
      formData.get("first_name") ?? ""
    ).trim();

    const lastName = String(
      formData.get("last_name") ?? ""
    ).trim();

    const email = String(
      formData.get("email") ?? ""
    ).trim().toLowerCase();

    const specialization = String(
      formData.get("specialization") ?? ""
    ).trim();

    const bio = String(
      formData.get("bio") ?? ""
    ).trim();

    const activeValue = formData.get("is_active");

    if (
      activeValue !== "true" &&
      activeValue !== "false"
    ) {
      return {
        success: false,
        error: "Estado del entrenador inválido."
      };
    }

    const isActive = activeValue === "true";

    if (
      !firstName ||
      !lastName ||
      firstName.length > 100 ||
      lastName.length > 100
    ) {
      return {
        success: false,
        error: "Nombre o apellido inválido."
      };
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return {
        success: false,
        error: "Correo electrónico inválido."
      };
    }

    if (
      specialization.length > 255 ||
      bio.length > 5000
    ) {
      return {
        success: false,
        error: "La información profesional es demasiado extensa."
      };
    }

    const [updated] = await sql`
      WITH target AS (
        SELECT
          t.id,
          t.user_id,
          t.is_active,
          u.email
        FROM public.trainers t
        JOIN public.users u
          ON u.id = t.user_id
          AND u.gym_id = t.gym_id
          AND u.role = 'trainer'
        WHERE t.id = ${trainerId}
          AND t.gym_id = ${session.gymId}
        FOR UPDATE OF t, u
      ),
      updated_user AS (
        UPDATE public.users u
        SET
          email = ${email},
          updated_at = NOW(),
          session_version = u.session_version +
            CASE
              WHEN target.email IS DISTINCT FROM ${email}
                OR target.is_active IS DISTINCT FROM ${isActive}
              THEN 1
              ELSE 0
            END
        FROM target
        WHERE u.id = target.user_id
          AND u.gym_id = ${session.gymId}
          AND u.role = 'trainer'
        RETURNING u.id
      ),
      updated_trainer AS (
        UPDATE public.trainers t
        SET
          first_name = ${firstName},
          last_name = ${lastName},
          specialization = ${specialization || null},
          bio = ${bio || null},
          is_active = ${isActive},
          updated_at = NOW()
        FROM target, updated_user
        WHERE t.id = target.id
          AND t.user_id = updated_user.id
          AND t.gym_id = ${session.gymId}
        RETURNING t.id
      )
      SELECT id FROM updated_trainer
    `;

    if (!updated) {
      return {
        success: false,
        error: "Entrenador no encontrado."
      };
    }

    revalidatePath("/admin/entrenadores");
    revalidatePath("/admin/clases");
    revalidatePath("/admin/miembros");
    revalidatePath("/trainer");

    return { success: true };

  } catch (error) {
    console.error("Error al actualizar entrenador:", error);

    if ((error as { code?: string })?.code === "23505") {
      return {
        success: false,
        error: "El correo electrónico ya está registrado."
      };
    }

    return {
      success: false,
      error: "No se pudo actualizar el entrenador."
    };
  }
}

export async function createTrainer(formData: FormData) {
  const firstName = formData.get("first_name") as string;
  const lastName = formData.get("last_name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const specialization = formData.get("specialization") as string;
  const bio = formData.get("bio") as string;

  if (!firstName || !lastName || !email || !password) {
    return { error: "Nombre, apellido, correo y contraseña son obligatorios." };
  }

  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "trainers");
    const gymId = session.gymId;
    const capacityError = await checkSaaSCapacity(gymId, "trainers");
    if (capacityError) return { error: capacityError };

    // 1. Encriptamos la clave con bcryptjs
    const hashedPassword = await bcrypt.hash(password, 10);

    // 2. Insertamos el hash en la columna password_hash
    const userResult = await sql`
      INSERT INTO users (email, password_hash, role, gym_id)
      VALUES (${email.toLowerCase()}, ${hashedPassword}, 'trainer', ${gymId})
      RETURNING id
    `;

    if (userResult.length === 0) {
      return { error: "No se pudo crear el usuario base." };
    }

    const userId = userResult[0].id;

    // 3. Insertamos el perfil del entrenador
    await sql`
      INSERT INTO trainers (user_id, first_name, last_name, specialization, bio, is_active, gym_id)
      VALUES (${userId}, ${firstName.trim()}, ${lastName.trim()}, ${specialization || null}, ${bio || null}, true, ${gymId})
    `;

    revalidatePath("/admin/entrenadores");
    return { success: true };
  } catch (error: any) {
    console.error("Error al crear entrenador:", error);
    if (error?.code === "23505") {
      return { error: "Ya existe un usuario registrado con este correo electrónico." };
    }
    return { error: "Ocurrió un error al intentar crear el entrenador." };
  }
}

// ==================== ATTENDANCE ====================

export async function recordAttendance(memberId: number) {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "attendance");
    const [member] = await sql`
      SELECT id FROM members WHERE id = ${memberId} AND gym_id = ${session.gymId}
    `;
    if (!member) return { error: "Miembro no encontrado" };

    const result = await processCheckInAction(`MEMBER_ID:${memberId}`);
    if (!result || result.success !== true) {
      return { error: result?.message || "Acceso no permitido" };
    }
    revalidateTag("attendance", "max");
    return { success: true };
  } catch (error) {
    console.error("Error recording attendance:", error);
    return { error: "Error al registrar asistencia" };
  }
}

export async function getAttendanceStats(): Promise<AttendanceStat[]> {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "attendance");

    const stats = await sql`
      SELECT
        COUNT(*) AS total_visits,
        COUNT(DISTINCT a.member_id) AS unique_members,
        (
          a.check_in AT TIME ZONE 'UTC'
          AT TIME ZONE 'America/Argentina/Buenos_Aires'
        )::date AS date
      FROM attendance a
      JOIN members m ON a.member_id = m.id
      WHERE a.check_in >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '30 days'
        AND m.gym_id = ${session.gymId}
      GROUP BY 3
      ORDER BY date DESC
    `;

    return stats as AttendanceStat[];
  } catch (error) {
    console.error("Error fetching attendance stats:", error);
    return [];
  }
}

// ==================== DASHBOARD STATS ====================

export async function getDashboardStats() {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "dashboard");

    const [members, activeSubscriptions, todayAttendance, revenue] =
      await Promise.all([
        sql`
          SELECT COUNT(*) AS count
          FROM members
          WHERE status = 'active'
            AND gym_id = ${session.gymId}
        `,
        sql`
          SELECT COUNT(*) AS count
          FROM subscriptions s
          JOIN members m ON s.member_id = m.id
          WHERE s.status = 'active'
            AND m.gym_id = ${session.gymId}
        `,
        sql`
          SELECT COUNT(*) AS count
          FROM attendance a
          JOIN members m ON a.member_id = m.id
          WHERE (
            a.check_in AT TIME ZONE 'UTC'
            AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )::date = (
            NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )::date
            AND m.gym_id = ${session.gymId}
        `,
        sql`
          SELECT COALESCE(SUM(p.amount), 0) AS total
          FROM payments p
          JOIN members m ON p.member_id = m.id
          WHERE DATE_TRUNC(
            'month',
            p.payment_date AT TIME ZONE 'UTC'
            AT TIME ZONE 'America/Argentina/Buenos_Aires'
          ) = DATE_TRUNC(
            'month',
            NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )
            AND m.gym_id = ${session.gymId}
        `,
      ]);

    return {
      totalMembers: Number(members[0]?.count || 0),
      activeSubscriptions: Number(activeSubscriptions[0]?.count || 0),
      todayAttendance: Number(todayAttendance[0]?.count || 0),
      monthlyRevenue: Number(revenue[0]?.total || 0),
    };
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    return {
      totalMembers: 0,
      activeSubscriptions: 0,
      todayAttendance: 0,
      monthlyRevenue: 0,
    };
  }
}
// ==================== TRAINER---RUTINAS (ÚNICA Y CORREGIDA) ====================

// 2. GUARDAR O ACTUALIZAR RUTINA
export async function saveOrUpdateRoutine(
  title: string,
  notes: string,
  routineId?: number
) {
  const session = await getSession();
  if (!session || session.role !== "trainer") {
    return { error: "No autorizado. Debes ser un entrenador." };
  }

  try {
    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const trainerResult = await sql`
      SELECT id FROM trainers WHERE user_id = ${session.id}
    `;

    if (trainerResult.length === 0) {
      return { error: "Tu usuario no tiene un perfil de entrenador registrado." };
    }

    const realTrainerId = trainerResult[0].id;

    if (routineId) {
      // MODO EDICIÓN
      const updateResult = await sql`
        UPDATE routines
        SET title = ${title}, notes = ${notes}
        WHERE id = ${Number(routineId)} AND trainer_id = ${realTrainerId}
        RETURNING id;
      `;

      if (updateResult.length === 0) {
        return { error: "La rutina no existe o no tienes permisos para editarla." };
      }
    } else {
      // MODO CREACIÓN (Insertamos con is_archived = false por defecto)
      await sql`
        INSERT INTO routines (title, notes, trainer_id, is_archived)
        VALUES (${title}, ${notes}, ${realTrainerId}, FALSE);
      `;
    }

    revalidatePath("/trainer/rutinas");
    return { success: true };
  } catch (error: any) {
    console.error("❌ Error en saveOrUpdateRoutine:", error);
    return { error: error.message || "Error al procesar la rutina." };
  }
}

// 1. OBTENER RUTINAS
export async function getTrainerRoutines(_userId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) return [];

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const trainerResult = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
    `;

    if (trainerResult.length === 0) return [];

    const realTrainerId = trainerResult[0].id;

    // Traemos las rutinas asignadas a ese trainer_id que no estén archivadas
    const routines = await sql`
      SELECT id, title, notes
      FROM routines
      WHERE trainer_id = ${realTrainerId}
        AND (is_archived IS FALSE OR is_archived IS NULL)
      ORDER BY id DESC
    `;

    return routines;
  } catch (error) {
    console.error("❌ Error en getTrainerRoutines:", error);
    return [];
  }
}

export async function getTrainerMembersFromAdmin(
  trainerId: number
) {
  const session = await requireGymAdminSession();

  try {
    await requireModuleAccess(session, "trainers");
    await requireModuleAccess(session, "members");
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "El módulo no está habilitado"
    ) {
      return null;
    }

    throw error;
  }

  if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
    return null;
  }

  const rows = await sql`
    SELECT
      t.id AS trainer_id,
      t.first_name AS trainer_first_name,
      t.last_name AS trainer_last_name,
      t.is_active AS trainer_is_active,
      m.id AS member_id,
      m.first_name,
      m.last_name,
      m.phone,
      m.status,
      u.email
    FROM public.trainers t
    LEFT JOIN public.members m
      ON m.trainer_id = t.id
      AND m.gym_id = t.gym_id
    LEFT JOIN public.users u
      ON u.id = m.user_id
      AND u.gym_id = t.gym_id
      AND u.role = 'member'
    WHERE t.id = ${trainerId}
      AND t.gym_id = ${session.gymId}
    ORDER BY m.first_name, m.last_name, m.id
  `;

  if (!rows.length) {
    return null;
  }

  const trainer = rows[0];

  return {
    trainer: {
      id: Number(trainer.trainer_id),
      first_name: String(trainer.trainer_first_name),
      last_name: String(trainer.trainer_last_name),
      is_active: trainer.trainer_is_active === true,
    },
    members: rows
      .filter((row) => row.member_id != null)
      .map((row) => ({
        id: Number(row.member_id),
        first_name: String(row.first_name ?? ""),
        last_name: String(row.last_name ?? ""),
        email: String(row.email ?? ""),
        phone: String(row.phone ?? ""),
        status: String(row.status ?? ""),
      })),
  };
}

export async function getTrainerClassesFromAdmin(
  trainerId: number
) {
  const session = await requireGymAdminSession();

  try {
    await requireModuleAccess(session, "trainers");
    await requireModuleAccess(session, "classes");
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "El módulo no está habilitado"
    ) {
      return null;
    }

    throw error;
  }

  if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
    return null;
  }

  const rows = await sql`
    SELECT
      t.id AS trainer_id,
      t.first_name,
      t.last_name,
      t.is_active AS trainer_is_active,
      c.id AS class_id,
      c.name,
      c.description,
      c.category,
      c.capacity,
      c.duration_minutes,
      c.difficulty,
      c.is_active AS class_is_active,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', s.id,
              'day_of_week', s.day_of_week,
              'start_time', s.start_time::text,
              'end_time', s.end_time::text,
              'room', s.room,
              'is_active', s.is_active
            )
            ORDER BY s.day_of_week, s.start_time
          )
          FROM public.class_schedule s
          WHERE s.class_id = c.id
        ),
        '[]'::json
      ) AS schedules
    FROM public.trainers t
    LEFT JOIN public.classes c
      ON c.trainer_id = t.id
    WHERE t.id = ${trainerId}
      AND t.gym_id = ${session.gymId}
    ORDER BY c.name, c.id
  `;

  if (!rows.length) {
    return null;
  }

  const trainer = rows[0];

  return {
    trainer: {
      id: Number(trainer.trainer_id),
      first_name: String(trainer.first_name),
      last_name: String(trainer.last_name),
      is_active: trainer.trainer_is_active === true,
    },
    classes: rows
      .filter((row) => row.class_id != null)
      .map((row) => ({
        id: Number(row.class_id),
        name: String(row.name ?? ""),
        description: String(row.description ?? ""),
        category: String(row.category ?? ""),
        capacity: Number(row.capacity),
        duration_minutes: Number(row.duration_minutes),
        difficulty: String(row.difficulty ?? ""),
        is_active: row.class_is_active === true,
        schedules: Array.isArray(row.schedules)
          ? row.schedules.map((schedule) => ({
              id: Number(schedule.id),
              day_of_week: Number(schedule.day_of_week),
              start_time: String(schedule.start_time),
              end_time: String(schedule.end_time),
              room: String(schedule.room ?? ""),
              is_active: schedule.is_active === true,
            }))
          : [],
      })),
  };
}

export async function getTrainerMembers(_userId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) return [];

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "members");
    const trainerRes = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;
    if (!trainerRes.length) return [];
    const trainerId = trainerRes[0].id;

    const res = await sql`
      SELECT
        m.id,
        m.first_name,
        m.last_name,
        m.phone,
        m.status,
        m.routine_id,
        r.title AS routine_name,
        (
          SELECT wl.completed_at
          FROM workout_logs wl
          WHERE wl.member_id = m.id
          ORDER BY wl.completed_at DESC
          LIMIT 1
        ) AS last_workout_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', r_sub.id,
                'title', r_sub.title
              )
            )
            FROM member_routines mr
            JOIN routines r_sub ON mr.routine_id = r_sub.id
            WHERE (mr.member_id = m.id OR mr.member_id = m.user_id)
              AND (mr.is_active = true OR mr.is_active IS NULL)
              AND (r_sub.is_archived IS FALSE OR r_sub.is_archived IS NULL)
          ),
          '[]'::json
        ) AS routines
      FROM members m
      LEFT JOIN routines r ON m.routine_id = r.id
      WHERE m.trainer_id = ${trainerId}
      ORDER BY m.id DESC
    `;

    return res;
  } catch (error) {
    console.error("Error al obtener alumnos:", error);
    return [];
  }
}

export async function assignRoutineToMember(
  memberIdOrUserId: number,
  routineId: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { success: false, error: "No autorizado." };
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) {
      return { success: false, error: "Perfil de entrenador no encontrado." };
    }

    const [routine] = await sql`
      SELECT id
      FROM routines
      WHERE id = ${routineId}
        AND trainer_id = ${trainer.id}
        AND (is_archived IS FALSE OR is_archived IS NULL)
      LIMIT 1
    `;

    if (!routine) {
      return { success: false, error: "Rutina no encontrada." };
    }

    const memberRes = await sql`
      SELECT id
      FROM members
      WHERE (id = ${memberIdOrUserId} OR user_id = ${memberIdOrUserId})
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
      LIMIT 1
    `;

    if (!memberRes.length) {
      return { success: false, error: "El alumno no existe o no está asignado a este entrenador." };
    }

    const realMemberId = Number(memberRes[0].id);

    const existing = await sql`
      SELECT id
      FROM member_routines
      WHERE member_id = ${realMemberId}
        AND routine_id = ${routineId}
      LIMIT 1
    `;

    if (existing.length === 0) {
      await sql`
        INSERT INTO member_routines (member_id, routine_id, is_active)
        VALUES (${realMemberId}, ${routineId}, true)
      `;
    } else {
      await sql`
        UPDATE member_routines
        SET is_active = true
        WHERE member_id = ${realMemberId}
          AND routine_id = ${routineId}
      `;
    }

    await sql`
      UPDATE members
      SET routine_id = ${routineId}, updated_at = NOW()
      WHERE id = ${realMemberId}
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
    `;

    revalidatePath("/trainer/alumnos");
    revalidatePath("/miembro");
    revalidatePath("/miembro/rutina");

    return { success: true };
  } catch (error) {
    console.error("Error al asignar rutina:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al asignar rutina",
    };
  }
}
// ==================== MIEMBRO → VER RUTINA ====================

export async function getMemberRoutines(_memberUserId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "member" || session.gymId == null) {
      return [];
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const memberResult = await sql`
      SELECT id
      FROM members
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (memberResult.length === 0) return [];
    const memberId = Number(memberResult[0].id);

    const routinesResult = await sql`
      SELECT r.id, r.title, r.notes, mr.id as assignment_id
      FROM member_routines mr
      JOIN routines r ON mr.routine_id = r.id
      JOIN trainers t ON t.id = r.trainer_id
      WHERE mr.member_id = ${memberId}
        AND t.gym_id = ${session.gymId}
        AND (mr.is_active IS TRUE OR mr.is_active IS NULL)
        AND (r.is_archived IS FALSE OR r.is_archived IS NULL)
      ORDER BY mr.id DESC
    `;

    return routinesResult.map((routine) => {
      let exercises = [];
      try {
        if (typeof routine.notes === "string" && routine.notes.trim().startsWith("[")) {
          exercises = JSON.parse(routine.notes);
        } else if (Array.isArray(routine.notes)) {
          exercises = routine.notes;
        }
      } catch (e) {
        console.error(`Error parseando ejercicios de rutina #${routine.id}:`, e);
      }

      return {
        id: Number(routine.id),
        title: routine.title || "Sin título",
        exercises,
        exercise_count: exercises.length,
      };
    });
  } catch (error) {
    console.error("Error fetching member routines:", error);
    return [];
  }
}


// ==================== TRAINER STATS ====================

export async function getTrainerStats(_userId: number) {
  const empty = { totalAlumnos: 0, totalRutinas: 0, assignmentRate: 0 };
  try {
    const session = await requireTenantSession();

if (session.role !== "trainer") {
  return empty;
}

    const trainerRes = await sql`
      SELECT id FROM trainers
      WHERE user_id = ${session.id} AND gym_id = ${session.gymId}
      LIMIT 1
    `;
    if (!trainerRes.length) return empty;
    const trainerId = Number(trainerRes[0].id);

    const [students, plans, assigned] = await Promise.all([
      sql`
        SELECT COUNT(DISTINCT tm.member_id)::int AS count
        FROM trainer_members tm
        JOIN members m ON m.id = tm.member_id AND m.gym_id = ${session.gymId}
        WHERE tm.trainer_id = ${trainerId}
      `,
      sql`
        SELECT COUNT(*)::int AS count FROM training_plans
        WHERE gym_id = ${session.gymId} AND trainer_id = ${trainerId}
      `,
      sql`
        SELECT COUNT(DISTINCT mtp.member_id)::int AS count
        FROM member_training_plans mtp
        JOIN trainer_members tm
          ON tm.member_id = mtp.member_id AND tm.trainer_id = ${trainerId}
        WHERE mtp.gym_id = ${session.gymId}
          AND mtp.trainer_id = ${trainerId}
          AND mtp.status = 'active'
      `,
    ]);
    const totalAlumnos = Number(students[0]?.count || 0);
    const totalAsignados = Number(assigned[0]?.count || 0);
    return {
      totalAlumnos,
      totalRutinas: Number(plans[0]?.count || 0),
      assignmentRate: totalAlumnos > 0 ? Math.round((totalAsignados / totalAlumnos) * 100) : 0,
    };
  } catch (error) {
    console.error("Error en getTrainerStats:", error);
    return empty;
  }
}

export async function logWorkout(routineId: number, details: any) {
  const session = await getSession();

  if (!session || session.role !== "member" || session.gymId == null) {
    return { success: false, error: "No autorizado" };
  }

  try {
    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const memberRes = await sql`
      SELECT id
      FROM members
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (memberRes.length === 0) {
      return { success: false, error: "Miembro no encontrado" };
    }

    const memberId = Number(memberRes[0].id);

    const assignedRoutine = await sql`
      SELECT r.id
      FROM routines r
      JOIN trainers t ON t.id = r.trainer_id
      WHERE r.id = ${Number(routineId)}
        AND t.gym_id = ${session.gymId}
        AND (r.is_archived IS FALSE OR r.is_archived IS NULL)
        AND (
          EXISTS (
            SELECT 1
            FROM member_routines mr
            WHERE mr.member_id = ${memberId}
              AND mr.routine_id = r.id
              AND (mr.is_active IS TRUE OR mr.is_active IS NULL)
          )
          OR EXISTS (
            SELECT 1
            FROM members m
            WHERE m.id = ${memberId}
              AND m.routine_id = r.id
          )
        )
      LIMIT 1
    `;

    if (assignedRoutine.length === 0) {
      return { success: false, error: "La rutina no está asignada a este miembro" };
    }

    await sql`
  INSERT INTO workout_logs (member_id, routine_id, completed_at, details)
  VALUES (
    ${memberId},
    ${Number(routineId)},
    NOW() AT TIME ZONE 'UTC',
    ${JSON.stringify(details)}
  )
`;

    revalidatePath("/miembro");
    revalidatePath("/miembro/rutina");
    revalidatePath("/trainer/alumnos");

    return { success: true };
  } catch (error) {
    console.error("Error al guardar el entrenamiento:", error);
    return { success: false, error: "Error de servidor al registrar el entrenamiento" };
  }
}


export async function getCurrentUserId(): Promise<number | null> {
  try {
    const session = await getSession();
    return session ? Number(session.id) : null;
  } catch (error) {
    console.error("Error obteniendo usuario actual:", error);
    return null;
  }
}


export async function getMemberRoutinesWithStatus(_userId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "member" || session.gymId == null) {
      return [];
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const memberRes = await sql`
      SELECT id, routine_id, trainer_id
      FROM members
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
        AND trainer_id IS NOT NULL
        AND routine_id IS NOT NULL
      LIMIT 1
    `;

    if (!memberRes.length) return [];
    const member = memberRes[0];

    const routines = await sql`
      SELECT
        r.id,
        r.title,
        COALESCE(
          (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id), 0
        ) as exercise_count
      FROM routines r
      JOIN trainers t ON t.id = r.trainer_id
      WHERE r.id = ${member.routine_id}
        AND t.id = ${member.trainer_id}
        AND t.gym_id = ${session.gymId}
        AND (r.is_archived IS FALSE OR r.is_archived IS NULL)
      LIMIT 1
    `;

    if (!routines.length) return [];

    const todayLog = await sql`
  SELECT id
  FROM workout_logs
  WHERE member_id = ${member.id}
    AND routine_id = ${member.routine_id}
    AND (
      completed_at AT TIME ZONE 'UTC'
        AT TIME ZONE 'America/Argentina/Buenos_Aires'
    )::date = public.kivra_today()
  LIMIT 1
`;

    const completedToday = todayLog.length > 0;

    return routines.map((r) => ({
      id: Number(r.id),
      title: String(r.title || "Rutina Asignada"),
      exercise_count: Number(r.exercise_count || 0),
      completedToday,
    }));
  } catch (error) {
    console.error("Error en getMemberRoutinesWithStatus:", error);
    return [];
  }
}

function formatWorkoutTime(dateStringOrObject: string | Date): string {
  if (!dateStringOrObject) return "";

  const date = new Date(dateStringOrObject);

  // Formateamos usando la zona horaria de Argentina en 24hs
  const timeFormatted = new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false, // Usar 24h (ej: 21:36)
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);

  return `${timeFormatted} hs`;
}


export async function getMemberRoutineData(routineId: number) {
  try {
    const session = await getSession();
    if (!session || session.gymId == null) return null;

    let routineRes: any[] = [];

    if (session.role === "member") {
    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
      routineRes = await sql`
        SELECT r.id, r.title, r.notes
        FROM routines r
        JOIN trainers t ON t.id = r.trainer_id
        JOIN members m ON m.user_id = ${session.id}
          AND m.gym_id = ${session.gymId}
        WHERE r.id = ${Number(routineId)}
          AND t.gym_id = ${session.gymId}
          AND (r.is_archived IS FALSE OR r.is_archived IS NULL)
          AND (
            m.routine_id = r.id
            OR EXISTS (
              SELECT 1
              FROM member_routines mr
              WHERE mr.member_id = m.id
                AND mr.routine_id = r.id
                AND (mr.is_active IS TRUE OR mr.is_active IS NULL)
            )
          )
        LIMIT 1
      `;
    } else if (session.role === "trainer") {
      routineRes = await sql`
        SELECT r.id, r.title, r.notes
        FROM routines r
        JOIN trainers t ON t.id = r.trainer_id
        WHERE r.id = ${Number(routineId)}
          AND t.user_id = ${session.id}
          AND t.gym_id = ${session.gymId}
          AND (r.is_archived IS FALSE OR r.is_archived IS NULL)
        LIMIT 1
      `;
    } else {
      return null;
    }

    if (!routineRes.length) return null;
    const routine = routineRes[0];

    const dbExercises = await sql`
      SELECT name, image_url, muscle_group, equipment
      FROM exercises
    `;

    const exerciseMap = new Map(
      dbExercises.map((e) => [e.name.toLowerCase().trim(), e])
    );

    let parsedBlocks = [];
    try {
      if (typeof routine.notes === "string" && routine.notes.trim().startsWith("[")) {
        parsedBlocks = JSON.parse(routine.notes);
      } else if (Array.isArray(routine.notes)) {
        parsedBlocks = routine.notes;
      }
    } catch {
      parsedBlocks = [];
    }

    const enrichedBlocks = parsedBlocks.map((block: any) => {
      const blockName = (block.nombre || block.name || "").toLowerCase().trim();
      const match = exerciseMap.get(blockName);

      return {
        ...block,
        image_url: match?.image_url || block.image_url || block.imagen || "/placeholder-exercise.jpg",
        muscle_group: match?.muscle_group || block.muscle_group,
        equipment: match?.equipment || block.equipment,
      };
    });

    return {
      id: Number(routine.id),
      title: routine.title || "Sin Título",
      bloques: enrichedBlocks,
    };
  } catch (error) {
    console.error("Error al obtener la rutina:", error);
    return null;
  }
}

// app/actions.ts

export async function getExercisesList() {
  try {
    const session = await requireTenantSession();

    if (session.role !== "trainer") {
      return [];
    }

    await requireModuleAccess(session, "training");

    const exercises = await sql`
      SELECT id, name, muscle_group
      FROM exercises
      ORDER BY name ASC
    `;

    return exercises;
  } catch (error) {
    console.error("Error al obtener lista de ejercicios:", error);
    return [];
  }
}

export async function deleteRoutine(routineId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { success: false, error: "No autorizado" };
    }

    const id = Number(routineId);

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) {
      return { success: false, error: "Entrenador no encontrado" };
    }

    const [routine] = await sql`
      SELECT id
      FROM routines
      WHERE id = ${id}
        AND trainer_id = ${trainer.id}
      LIMIT 1
    `;

    if (!routine) {
      return { success: false, error: "Rutina no encontrada o sin permisos" };
    }

    await sql`
      UPDATE members
      SET routine_id = NULL
      WHERE routine_id = ${id}
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
    `;

    await sql`
      DELETE FROM member_routines mr
      USING members m
      WHERE mr.member_id = m.id
        AND mr.routine_id = ${id}
        AND m.gym_id = ${session.gymId}
        AND m.trainer_id = ${trainer.id}
    `;

    await sql`
      UPDATE routines
      SET is_archived = TRUE
      WHERE id = ${id}
        AND trainer_id = ${trainer.id}
    `;

    revalidatePath("/trainer/rutinas");
    revalidatePath("/trainer/alumnos");
    revalidatePath("/trainer");
    revalidatePath("/miembro");

    return { success: true };
  } catch (error: any) {
    console.error("Error al archivar rutina:", error);
    return { success: false, error: error.message };
  }
}

// app/actions.ts

export async function resetTodayWorkout(memberId: number, routineId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { success: false, error: "No autorizado" };
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) {
      return { success: false, error: "Entrenador no encontrado" };
    }

    const [member] = await sql`
      SELECT id
      FROM members
      WHERE id = ${Number(memberId)}
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
      LIMIT 1
    `;

    if (!member) {
      return { success: false, error: "Alumno no encontrado o sin permisos" };
    }

    const [routine] = await sql`
      SELECT r.id
      FROM routines r
      WHERE r.id = ${Number(routineId)}
        AND r.trainer_id = ${trainer.id}
        AND (
          EXISTS (
            SELECT 1
            FROM member_routines mr
            WHERE mr.member_id = ${member.id}
              AND mr.routine_id = r.id
          )
          OR EXISTS (
            SELECT 1
            FROM members m
            WHERE m.id = ${member.id}
              AND m.routine_id = r.id
          )
        )
      LIMIT 1
    `;

    if (!routine) {
      return { success: false, error: "Rutina no asignada a este alumno" };
    }

    await sql`
      DELETE FROM workout_logs
      WHERE member_id = ${member.id}
        AND routine_id = ${Number(routineId)}
        AND (
  completed_at AT TIME ZONE 'UTC'
    AT TIME ZONE 'America/Argentina/Buenos_Aires'
)::date = public.kivra_today()
    `;

    revalidatePath("/miembro");
    revalidatePath("/trainer/alumnos");

    return { success: true };
  } catch (error: any) {
    console.error("Error al reiniciar entrenamiento:", error);
    return { success: false, error: error.message };
  }
}


export async function removeMemberFromTrainer(memberId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { error: "No autorizado" };
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "members");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) {
      return { error: "Entrenador no encontrado" };
    }

    const updated = await sql`
      UPDATE members
      SET trainer_id = NULL, routine_id = NULL
      WHERE id = ${Number(memberId)}
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
      RETURNING id
    `;

    if (updated.length === 0) {
      return { error: "Alumno no encontrado o sin permisos" };
    }

    revalidatePath("/trainer/alumnos");
    revalidatePath("/miembro");
    return { success: true };
  } catch (error) {
    console.error("Error al desvincular:", error);
    return { error: "No se pudo desvincular al alumno." };
  }
}

export async function getMemberWorkoutHistory(memberId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return [];
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) return [];

    const [member] = await sql`
      SELECT id
      FROM members
      WHERE id = ${Number(memberId)}
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
      LIMIT 1
    `;

    if (!member) return [];

    const history = await sql`
      SELECT
        wl.id,
        wl.completed_at,
        wl.details,
        r.title as routine_title
      FROM workout_logs wl
      LEFT JOIN routines r ON r.id = wl.routine_id
      WHERE wl.member_id = ${member.id}
      ORDER BY wl.completed_at DESC
    `;

    return history;
  } catch (error) {
    console.error("Error al obtener historial:", error);
    return [];
  }
}




export async function updateProfile(formData: FormData) {
  const session = await getSession();

  if (!session || session.role !== "member" || session.gymId == null) {
    return { error: "No autorizado" };
  }

  const input: MemberProfileInput = {
    first_name: formData.get("firstName"),
    last_name: formData.get("lastName"),
    phone: formData.get("phone"),
    dni: formData.get("dni"),
    date_of_birth: formData.get("dateOfBirth"),
    gender: formData.get("gender"),
    address: formData.get("address"),
    emergency_contact: formData.get("emergencyContact"),
    emergency_phone: formData.get("emergencyPhone"),
  };

  const validation = validateMemberProfile(input);

  if (!validation.success) {
    return { error: validation.error };
  }

  const data = validation.data;

  try {
    const result = await sql`
      UPDATE public.members
      SET
        first_name = ${data.first_name},
        last_name = ${data.last_name},
        phone = ${data.phone},
        dni = CASE
          WHEN ${formData.has("dni")}
          THEN ${data.dni}::varchar
          ELSE dni
        END,
        date_of_birth = CASE
          WHEN ${formData.has("dateOfBirth")}
          THEN ${data.date_of_birth}::date
          ELSE date_of_birth
        END,
        gender = CASE
          WHEN ${formData.has("gender")}
          THEN ${data.gender}::varchar
          ELSE gender
        END,
        address = CASE
          WHEN ${formData.has("address")}
          THEN ${data.address}::text
          ELSE address
        END,
        emergency_contact = ${data.emergency_contact},
        emergency_phone = CASE
          WHEN ${formData.has("emergencyPhone")}
          THEN ${data.emergency_phone}::varchar
          ELSE emergency_phone
        END,
        updated_at = NOW()
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      RETURNING id
    `;

    if (result.length === 0) {
      return { error: "Perfil no encontrado" };
    }

    revalidateTag("members", "max");
    revalidatePath("/miembro/perfil");
    revalidatePath("/admin/miembros");

    return {
      success: "Datos actualizados correctamente",
    };
  } catch (error: unknown) {
    const dbError = error as {
      code?: string;
      constraint?: string;
    };

    if (
      dbError?.code === "23505" &&
      dbError?.constraint === "members_dni_key"
    ) {
      return {
        error: "El DNI ingresado no está disponible.",
      };
    }

    console.error("Error al actualizar perfil:", dbError?.code);

    return {
      error: "Error al guardar los datos",
    };
  }
}


export async function updateAvatar(imageUrl: string) {
  const session = await getSession();

  if (!session || session.role !== "member" || session.gymId == null) {
    return { error: "No autorizado" };
  }

  try {
    const result = await sql`
      UPDATE members
      SET avatar_url = ${imageUrl}
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      RETURNING id
    `;

    if (result.length === 0) {
      return { error: "Perfil no encontrado" };
    }

    revalidatePath("/miembro/perfil");
    return { success: true };
  } catch (error) {
    console.error("Error al actualizar avatar:", error);
    return { error: "No se pudo actualizar la foto" };
  }
}



export async function updatePassword(prevState: any, formData: FormData) {
  "use server";

  const session = await getSession();

  if (!session) {
    return { error: "No autorizado" };
  }

  const currentPassword = formData.get("currentPassword");
  const newPassword = formData.get("newPassword");
  const confirmPassword = formData.get("confirmPassword");

  if (
    typeof currentPassword !== "string" ||
    typeof newPassword !== "string" ||
    typeof confirmPassword !== "string" ||
    !currentPassword ||
    !newPassword ||
    !confirmPassword
  ) {
    return { error: "Todos los campos son obligatorios" };
  }

  if (newPassword !== confirmPassword) {
    return { error: "Las contraseñas nuevas no coinciden" };
  }

  if (
    newPassword.length < 8 ||
    new TextEncoder().encode(newPassword).length > 72
  ) {
    return {
      error: "La contraseña debe tener al menos 8 caracteres y no superar los 72 bytes",
    };
  }

  try {
    const [user] = await sql`
      SELECT password_hash
      FROM public.users
      WHERE id = ${session.id}
        AND role = ${session.role}
        AND gym_id IS NOT DISTINCT FROM ${session.gymId}::integer
        AND session_version = ${session.sessionVersion}
      LIMIT 1
    `;

    if (!user) {
      return { error: "Sesión inválida o revocada" };
    }

    // Validar la contraseña actual
    const isValid = await bcrypt.compare(
      currentPassword,
      user.password_hash
    );

    if (!isValid) {
      return { error: "La contraseña actual es incorrecta" };
    }

    if (await bcrypt.compare(newPassword, user.password_hash)) {
      return {
        error: "La nueva contraseña debe ser diferente de la actual",
      };
    }

    // Generar el nuevo hash
    const newHash = await bcrypt.hash(newPassword, 12);

    // Actualizar contraseña y revocar sesiones anteriores
    const [updated] = await sql`
      UPDATE public.users
      SET
        password_hash = ${newHash},
        session_version = session_version + 1
      WHERE id = ${session.id}
        AND role = ${session.role}
        AND gym_id IS NOT DISTINCT FROM ${session.gymId}::integer
        AND session_version = ${session.sessionVersion}
        AND password_hash = ${user.password_hash}
      RETURNING id
    `;

    if (!updated) {
      return {
        error: "La cuenta fue modificada. Volvé a iniciar sesión.",
      };
    }

    // Eliminar la cookie de la sesión actual
    const cookieStore = await cookies();
    cookieStore.delete("session");

    revalidatePath("/miembro/perfil");

    return {
      success: "Contraseña actualizada. Volvé a iniciar sesión.",
    };
  } catch (error) {
    console.error("Error al cambiar contraseña:", error);

    return {
      error: "Error interno al actualizar la contraseña",
    };
  }
}


// En app/actions.ts

export async function getTrainerMembersAndRoutines(_userId: number) {
  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { members: [], routines: [] };
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const trainerRes = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainerRes || trainerRes.length === 0) {
      return { members: [], routines: [] };
    }

    const trainerId = trainerRes[0].id;

    // 2. Traer SOLO los miembros asociados a este entrenador
    const membersRes = await sql`
      SELECT
        m.id,
        m.full_name,
        m.gender,
        m.activity_type,
        m.level,
        m.routine_id
      FROM members m
      WHERE m.trainer_id = ${trainerId}
      ORDER BY m.full_name ASC
    `;

    // Normalizar los nombres para adaptarlos a la interfaz del cliente (first_name, last_name)
    const members = membersRes.map((m: any) => {
      const parts = (m.full_name || "").trim().split(" ");
      const firstName = parts[0] || "";
      const lastName = parts.slice(1).join(" ") || "";
      return {
        id: m.id,
        first_name: firstName,
        last_name: lastName,
        gender: m.gender,
        activity_type: m.activity_type,
        level: m.level,
        routine_id: m.routine_id,
      };
    });

    // 3. Traer SOLO las rutinas no archivadas de este entrenador
    const routinesRes = await sql`
      SELECT id, name, description
      FROM routines
      WHERE trainer_id = ${trainerId}
        AND (is_archived IS FALSE OR is_archived IS NULL)
      ORDER BY created_at DESC
    `;

    return {
      members,
      routines: routinesRes,
    };
  } catch (error) {
    console.error("Error al obtener miembros y rutinas del entrenador:", error);
    return { members: [], routines: [] };
  }
}

// ==================== ASIGNACIÓN MASIVA DE RUTINAS ====================

export async function assignRoutineToMultipleMembersBulk(
  memberIds: number[],
  routineId: number
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!memberIds || memberIds.length === 0 || !routineId) {
    return { success: false, count: 0, error: "Datos inválidos" };
  }

  try {
    const session = await getSession();
    if (!session || session.role !== "trainer" || session.gymId == null) {
      return { success: false, count: 0, error: "No autorizado" };
    }

    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "training");
    const [trainer] = await sql`
      SELECT id
      FROM trainers
      WHERE user_id = ${session.id}
        AND gym_id = ${session.gymId}
      LIMIT 1
    `;

    if (!trainer) {
      return { success: false, count: 0, error: "Entrenador no encontrado" };
    }

    const [routine] = await sql`
      SELECT id
      FROM routines
      WHERE id = ${routineId}
        AND trainer_id = ${trainer.id}
        AND (is_archived IS FALSE OR is_archived IS NULL)
      LIMIT 1
    `;

    if (!routine) {
      return { success: false, count: 0, error: "Rutina no encontrada" };
    }

    const realMembersRes = await sql`
      SELECT id
      FROM members
      WHERE (id = ANY(${memberIds}::int[]) OR user_id = ANY(${memberIds}::int[]))
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
    `;

    const realMemberIds = realMembersRes.map((m: any) => Number(m.id));

    if (realMemberIds.length === 0) {
      return { success: false, count: 0, error: "No se encontraron alumnos válidos." };
    }

    for (const mId of realMemberIds) {
      await sql`
        INSERT INTO member_routines (member_id, routine_id)
        VALUES (${mId}, ${routineId})
        ON CONFLICT DO NOTHING
      `;
    }

    await sql`
      UPDATE members
      SET routine_id = ${routineId},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ANY(${realMemberIds}::int[])
        AND gym_id = ${session.gymId}
        AND trainer_id = ${trainer.id}
    `;

    revalidatePath("/trainer");
    revalidatePath("/trainer/alumnos");
    revalidatePath("/miembro");

    return { success: true, count: realMemberIds.length };
  } catch (error) {
    console.error("Error en asignación masiva bulk:", error);
    return {
      success: false,
      count: 0,
      error: error instanceof Error ? error.message : "Error al procesar asignación masiva",
    };
  }
}


const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001")
  .replace(/\/api\/?$/, "")
  .replace(/\/$/, "");

function apiUrl(path: string) {
  return `${API_URL}/api${path.startsWith("/") ? path : `/${path}`}`;
}

async function getApiAuthHeaders() {


  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;

  if (!token) {
    throw new Error("Sesión requerida para acceder a la API.");
  }

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}



export async function connectMercadoPagoAction(): Promise<{
  success: boolean;
  authorizationUrl?: string;
  error?: string;
}> {
  try {
    const session = await requireGymAdminSession();

    await requireModuleAccess(session, "payments");

    const config = getMercadoPagoOAuthConfig();

// Validar el origen desde el que se inicia OAuth.
const requestHeaders = await headers();
const requestOrigin = requestHeaders.get("origin");

if (requestOrigin !== config.frontendOrigin) {
  return {
    success: false,
    error: "La vinculación debe iniciarse desde el dominio autorizado de Kivra.",
  };
}

    // Generar un secreto aleatorio de 256 bits.
    const randomBytes = crypto.getRandomValues(
      new Uint8Array(32)
    );

    const browserBinding = btoa(
      String.fromCharCode(...randomBytes)
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

    // Solicitar autorización al backend OAuth.
    const response = await fetch(config.connectUrl, {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({
        browserBinding,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return {
        success: false,
        error: "No se pudo iniciar la vinculación con Mercado Pago.",
      };
    }

    const result = await response.json();

    if (
      result?.success !== true ||
      typeof result.authorizationUrl !== "string"
    ) {
      return {
        success: false,
        error: "Respuesta de autorización inválida.",
      };
    }

    // Validar destino, callback y parámetros PKCE.
    if (
      !isValidMercadoPagoAuthorizationUrl(
        result.authorizationUrl,
        config.redirectUri
      )
    ) {
      return {
        success: false,
        error: "Destino de autorización inválido.",
      };
    }

    // Guardar el secreto en una cookie segura.
    const cookieStore = await cookies();

    cookieStore.set(
      MP_OAUTH_COOKIE_NAME,
      browserBinding,
      {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: MP_OAUTH_COOKIE_MAX_AGE,
      }
    );

    return {
      success: true,
      authorizationUrl: result.authorizationUrl,
    };
  } catch {
    return {
      success: false,
      error: "No se pudo iniciar la vinculación con Mercado Pago.",
    };
  }
}

// app/actions.ts
export async function getGymStatusAction(gymId: number | string) {
  if (!gymId) return null;

  try {
    const res = await fetch(apiUrl(`/gyms/${gymId}`), {
      method: "GET",
      headers: await getApiAuthHeaders(),
      cache: "no-store",
    });

    if (!res.ok) return null;

    const result = await res.json();

    // Si tu API devuelve { data: { status: "suspended" } }, retornamos directamente 'data'
    return result.data || result;
  } catch (error) {
    console.error("Error al obtener estado del gimnasio:", error);
    return null;
  }
}

// app/actions.ts

export async function createGymAction(formData: any): Promise<{
  success: boolean;
  data?: any;
  error?: string;
}> {
  try {
    const response = await fetch(apiUrl("/gyms"), {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify(formData),
    });

    const result = await response.json();

    if (!response.ok) {
      return { success: false, error: result.error || "Error al crear gimnasio" };
    }

    return { success: true, data: result.data || result };
  } catch (error) {
    return { success: false, error: "Error de conexión con el servidor" };
  }
}
export async function toggleGymStatusAction(gymId: number, newStatus: string) {
  try {
    const session = await requireSuperAdminSession();

    if (!Number.isSafeInteger(gymId) || gymId <= 0 || !["active", "suspended"].includes(newStatus)) {
      return { success: false, error: "Datos de gimnasio o estado inválidos." };
    }

    const [gym] = await sql`
      SELECT id, name, status FROM gyms WHERE id = ${gymId} LIMIT 1
    `;
    if (!gym) return { success: false, error: "Gimnasio no encontrado." };
    if (gym.status === newStatus) return { success: true };

    const res = await fetch(apiUrl(`/gyms/${gymId}/status`), {
      method: "PATCH",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({ status: newStatus }),
      cache: "no-store",
    });

    if (!res.ok) {
      return { success: false, error: "No se pudo actualizar el estado del gimnasio." };
    }

    const data = await res.json();
    if (data.success) {
      try {
        await sql`
          INSERT INTO saas_audit_log (actor_user_id, action, entity_type, entity_id, gym_id, details)
          VALUES (
            ${session.id},
            'gym_status_changed',
            'gym',
            ${String(gymId)},
            ${gymId},
            ${JSON.stringify({ gymName: gym.name, previousStatus: gym.status, newStatus })}::jsonb
          )
        `;
      } catch (auditError) {
        console.error("El gimnasio cambió de estado, pero falló el registro de auditoría:", auditError);
      }
      revalidatePath("/admin/gimnasios");
      revalidatePath("/admin/clientes");
      revalidatePath("/admin/actividad");
    }

    return data;
  } catch (error) {
    console.error("Error al actualizar estado del gimnasio:", error);
    return { success: false, error: "Error al actualizar estado" };
  }
}


export async function getGymsAction() {
  try {
    const res = await fetch(apiUrl("/gyms"), {
      method: "GET",
      headers: await getApiAuthHeaders(),
      cache: "no-store", // Garantiza datos frescos de los gimnasios
    });

    if (!res.ok) {
      return { success: false, data: [] };
    }

    const data = await res.json();
    return { success: true, data: data.data || data };
  } catch (error) {
    console.error("Error al obtener gimnasios:", error);
    return { success: false, data: [] };
  }
}

export async function processCheckInAction(identifier: string) {
  const session = await getSession();
  const gymId = session?.gymId;

  if (!gymId) {
    return { success: false, message: "Sesión inválida o gimnasio no detectado" };
  }

  try {
    if (!session || session.gymId == null) throw new Error("No autorizado");
    await requireModuleAccess(session, "attendance");
    const res = await fetch(apiUrl("/attendance/check-in"), {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({ identifier }),
      cache: "no-store",
    });

    return await res.json();
  } catch (error) {
    console.error("Error en processCheckInAction:", error);
    return { success: false, message: "Error al conectar con el servidor" };
  }
}

//Gestionar planes
export async function getPlansAction() {
  try {
    const session = await requireTenantSession();

    const res = await fetch(apiUrl("/memberships/plans"), {
      headers: await getApiAuthHeaders(),
      cache: "no-store",
    });

    if (!res.ok) {
      return [];
    }

    return await res.json();
  } catch (error) {
    console.error("Error al obtener planes:", error);
    return [];
  }
}


//Creacion de planes
export async function createPlanAction(formData: FormData) {
  const session = await getSession();
  const gymId = session?.gymId;

  const name = formData.get("name") as string;
  const price = formData.get("price");
  const durationMonths = formData.get("durationMonths");
  const description = formData.get("description") as string;
  const includesClasses = formData.get("includesClasses") === "true";
  const weeklyClassLimit = includesClasses ? Number(formData.get("weeklyClassLimit") || 0) : 0;

  try {
    await requireModuleAccess(await requireGymAdminSession(), "memberships");
    const res = await fetch(apiUrl("/memberships/plans"), {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({ name, price, durationMonths, description, includesClasses, weeklyClassLimit }),
    });

    const text = await res.text();

    try {
      const data = JSON.parse(text);
      return data;
    } catch {
      console.error("Respuesta inesperada del servidor (no es JSON):", text);
      return { success: false, error: "Respuesta no válida del servidor" };
    }
  } catch (error) {
    console.error("Error al crear plan:", error);
    if (error instanceof Error && error.message === "El módulo no está habilitado") {
      return { success: false, error: "El módulo Membresías no está habilitado para este gimnasio." };
    }
    return { success: false, error: "Error de conexión" };
  }
}

//Editar, eliminar y actualizar planes
export async function updatePlanAction(id: number, formData: FormData) {
  const name = formData.get("name") as string;
  const price = formData.get("price");
  const durationMonths = formData.get("durationMonths");
  const description = formData.get("description") as string;
  const isActive = formData.get("isActive") === "true";
  const includesClasses = formData.get("includesClasses") === "true";
  const weeklyClassLimit = includesClasses ? Number(formData.get("weeklyClassLimit") || 0) : 0;

  try {
    await requireModuleAccess(await requireGymAdminSession(), "memberships");
    const res = await fetch(apiUrl(`/memberships/plans/${id}`), {
      method: "PUT",
      headers: await getApiAuthHeaders(),

      body: JSON.stringify({ name, price, durationMonths, description, isActive, includesClasses, weeklyClassLimit }),
    });
    return await res.json();
  } catch (error) {
    console.error("Error al actualizar plan:", error);
    if (error instanceof Error && error.message === "El módulo no está habilitado") {
      return { success: false, error: "El módulo Membresías no está habilitado para este gimnasio." };
    }
    return { success: false, error: "Error de conexión" };
  }
}

export async function deletePlanAction(id: number) {
  try {
    await requireModuleAccess(await requireGymAdminSession(), "memberships");
    const res = await fetch(apiUrl(`/memberships/plans/${id}`), {
      method: "DELETE",
      headers: await getApiAuthHeaders(),
    });
    return await res.json();
  } catch (error) {
    console.error("Error al desactivar plan:", error);
    if (error instanceof Error && error.message === "El módulo no está habilitado") {
      return { success: false, error: "El módulo Membresías no está habilitado para este gimnasio." };
    }
    return { success: false, error: "Error de conexión" };
  }
}

// Actualizar estado del miembro (active, suspended, inactive)
export async function updateMemberStatusAction(memberId: number, status: string) {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "members");

    const result = await sql`
      UPDATE members
      SET status = ${status}, updated_at = NOW()
      WHERE id = ${memberId}
        AND gym_id = ${session.gymId}
      RETURNING id
    `;

    if (result.length === 0) {
      return { error: "Miembro no encontrado" };
    }

    revalidateTag("members", "max");
    return { success: true };
  } catch (error) {
    console.error("Error al actualizar estado:", error);
    return { error: "Error al cambiar el estado del miembro" };
  }
}

export async function deleteMemberAction(memberId: number) {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "members");

    const [member] = await sql`
      SELECT id
      FROM members
      WHERE id = ${memberId}
        AND gym_id = ${session.gymId}
    `;

    if (!member) {
      return { error: "Miembro no encontrado" };
    }

    await sql`
      DELETE FROM subscriptions
      WHERE member_id = ${memberId}
    `;

    await sql`
      DELETE FROM members
      WHERE id = ${memberId}
        AND gym_id = ${session.gymId}
    `;

    revalidateTag("members", "max");
    return { success: true };
  } catch (error) {
    console.error("Error al eliminar miembro:", error);
    return { error: "Error al eliminar el miembro" };
  }
}


export async function updateMemberAction(
  id: number,
  data: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    dni?: string | null;
    date_of_birth?: string | null;
    gender?: string | null;
    address?: string | null;
    emergency_contact?: string | null;
    emergency_phone?: string | null;
  }
) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");

    if (!Number.isSafeInteger(id) || id <= 0) {
      return {
        success: false,
        error: "Identificador de miembro inválido.",
      };
    }

    const validation = validateMemberProfile(data);

    if (!validation.success) {
      return {
        success: false,
        error: validation.error,
      };
    }

    const profile = validation.data;

    const updated = await sql`
      UPDATE public.members
      SET
        first_name = ${profile.first_name},
        last_name = ${profile.last_name},
        phone = ${profile.phone},

        dni = CASE
          WHEN ${data.dni !== undefined}
          THEN ${profile.dni}::varchar
          ELSE dni
        END,

        date_of_birth = CASE
          WHEN ${data.date_of_birth !== undefined}
          THEN ${profile.date_of_birth}::date
          ELSE date_of_birth
        END,

        gender = CASE
          WHEN ${data.gender !== undefined}
          THEN ${profile.gender}::varchar
          ELSE gender
        END,

        address = CASE
          WHEN ${data.address !== undefined}
          THEN ${profile.address}::text
          ELSE address
        END,

        emergency_contact = CASE
          WHEN ${data.emergency_contact !== undefined}
          THEN ${profile.emergency_contact}::varchar
          ELSE emergency_contact
        END,

        emergency_phone = CASE
          WHEN ${data.emergency_phone !== undefined}
          THEN ${profile.emergency_phone}::varchar
          ELSE emergency_phone
        END,

        updated_at = NOW()

      WHERE id = ${id}
        AND gym_id = ${session.gymId}

      RETURNING id
    `;

    if (updated.length === 0) {
      return {
        success: false,
        error: "Miembro no encontrado.",
      };
    }

    revalidateTag("members", "max");
    revalidatePath("/admin/miembros");
    revalidatePath(`/admin/miembros/${id}`);
    revalidatePath("/miembro/perfil");

    return { success: true };

  } catch (error: unknown) {
    const dbError = error as {
      code?: string;
      constraint?: string;
    };

    if (dbError?.code === "23505") {
      if (dbError.constraint === "members_dni_key") {
        return {
          success: false,
          error: "El DNI ingresado no está disponible.",
        };
      }

      return {
        success: false,
        error: "Uno de los datos ingresados ya está registrado.",
      };
    }

    console.error(
      "Error updating member:",
      dbError?.code
    );

    return {
      success: false,
      error: "Error al actualizar los datos del miembro.",
    };
  }
}

// Registros de miembros (vía QR)
export async function registerMemberAction(formData: FormData) {
  const emailRaw = formData.get("email") as string;
  const password = formData.get("password") as string;
  const fullName = formData.get("fullName") as string;
  const phone = formData.get("phone") as string;
  const gymIdParam = formData.get("gymId") as string;

  // Normalizar email para evitar fallas por espacios o mayúsculas
  const email = emailRaw ? emailRaw.trim().toLowerCase() : "";
  const gymId = Number(gymIdParam);

  if (!gymId || isNaN(gymId)) {
    return { success: false, error: "Gimnasio no especificado o inválido" };
  }

  try {
    // 1. Verificar si la cuenta de usuario (login) ya existe
    const existingUser = await sql`SELECT id FROM users WHERE LOWER(email) = ${email}`;
    if (existingUser.length > 0) {
      return { success: false, error: "El email ya se encuentra registrado" };
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const nameParts = fullName.trim().split(" ");
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    // 2. Crear credenciales en la tabla 'users'
    const [newUser] = await sql`
      INSERT INTO users (email, password_hash, role, gym_id, created_at, updated_at)
      VALUES (${email}, ${passwordHash}, 'member', ${gymId}, NOW(), NOW())
      RETURNING id
    `;

    // 3. BUSCAR si el admin ya le creó un legajo previo en 'members' sin user_id
const existingMember = await sql`
  SELECT id FROM members
  WHERE LOWER(TRIM(email)) = ${email}
    AND gym_id = ${gymId}
  ORDER BY created_at ASC
  LIMIT 1
`;

if (existingMember.length > 0) {
  // ---- CASO A: VINCULAR FICHA EXISTENTE
  await sql`
    UPDATE members
    SET
      user_id = ${newUser.id},
      phone = COALESCE(NULLIF(${phone}, ''), phone),
      updated_at = NOW()
    WHERE id = ${existingMember[0].id}
  `;
} else {
  // ---- CASO B: CREAR FICHA NUEVA ----
  await sql`
    INSERT INTO members (user_id, gym_id, first_name, last_name, email, phone, status, created_at, updated_at)
    VALUES (${newUser.id}, ${gymId}, ${firstName}, ${lastName}, ${email}, ${phone}, 'active', NOW(), NOW())
  `;
}

    return { success: true };
  } catch (error) {
    console.error("Error en el registro:", error);
    return { success: false, error: "Error al registrar la cuenta" };
  }
}




//Funcion para registrar asistencia de alumnos
export async function registerAttendanceAction(
  memberIdentifier: string
) {
  try {
    const session = await requireGymAdminSession();
    const gymId = session.gymId;

    if (!gymId) {
      return {
        success: false,
        error: "Sesión inválida o sin gimnasio asociado",
      };
    }

    let cleanInput = typeof memberIdentifier === "string" ? memberIdentifier.trim() : "";

if (!cleanInput) {
  return {
    success: false,
    error: "Seleccioná un socio o escaneá su credencial QR",
  };
}

// Validar credencial QR de Kivra.
if (cleanInput.startsWith("KIVRA:")) {
  const credential = parseMemberQr(cleanInput);

  if (!credential) {
    return {
      success: false,
      error: "Código QR de Kivra inválido",
    };
  }

  if (credential.gymId !== Number(gymId)) {
    return {
      success: false,
      error: "La credencial pertenece a otro gimnasio",
    };
  }

  cleanInput = String(credential.memberId);
}

    // La búsqueda no registra ingresos. Sólo se aceptan IDs explícitos o QR válidos.
    if (!/^[1-9]\d*$/.test(cleanInput) || !Number.isSafeInteger(Number(cleanInput))) {
      return { success: false, error: "Buscá y seleccioná al socio antes de registrar su ingreso." };
    }
    await requireModuleAccess(session, "attendance");
    const members = await sql`
      SELECT m.id, m.first_name, m.last_name
      FROM members m
      WHERE m.gym_id = ${gymId} AND m.id = ${Number(cleanInput)}
      LIMIT 1
    `;

    if (members.length === 0) {
      return {
        success: false,
        error: "Miembro no encontrado",
      };
    }

    const member = members[0];

    // 2. Enviar el ID del socio a la API.
    // La API valida membresía, pago, vencimiento,
    // estado del socio, cupos y escaneos duplicados.
    const response = await processCheckInAction(
  `MEMBER_ID:${member.id}`
);

    if (!response || typeof response.success !== "boolean") {
      return {
        success: false,
        error: "Respuesta inválida del control de acceso",
      };
    }

    // 3. Adaptar el resultado al formato que espera
    // app/admin/asistencias/page.tsx.
    const accessGranted = response.success === true;

    const result = {
      success: true,
      accessGranted,
      message:
        response.message ??
        (accessGranted
          ? "Acceso Permitido"
          : "Acceso Denegado"),
      member: {
        id: Number(response.member?.id ?? member.id),
        name:
          response.member?.name ??
          `${member.first_name} ${member.last_name}`,
        plan: response.member?.plan ?? null,
expiration: response.member?.endDate
  ? new Date(
      `${String(response.member.endDate).slice(0, 10)}T12:00:00`
    ).toLocaleDateString("es-AR")
  : null,
      },
    };

    if (accessGranted) {
      revalidatePath("/admin/asistencias");
      revalidatePath("/admin");
    }

    return result;
  } catch (error) {
    console.error(
      "Error al registrar asistencia:",
      error
    );

    return {
      success: false,
      error: error instanceof Error && error.message === "El módulo no está habilitado"
        ? "El módulo Asistencias no está habilitado para este gimnasio."
        : "Error interno al procesar el ingreso",
    };
  }
}

//Registrar pagos e historial de pagos

// Registrar pagos e historial de pagos
export async function createPayment(formData: FormData) {
  const memberId = Number(formData.get("memberId"));
  const planId = Number(formData.get("planId"));
  const paymentMethod = String(
    formData.get("paymentMethod") || ""
  ).trim();

  const transactionId = String(
    formData.get("transactionId") || ""
  ).trim() || null;

  const notes = String(
    formData.get("notes") || ""
  ).trim() || null;

  try {
    const session = await requireTenantSession();

    await requireModuleAccess(session, "payments");

    // Validar permisos del administrador.
    if (session.role !== "admin") {
      return {
        success: false,
        error: "No tenés permisos para registrar pagos.",
      };
    }

    // Validar identificadores y métodos de pago manuales.
    if (
  !Number.isSafeInteger(memberId) ||
  memberId <= 0 ||
  !Number.isSafeInteger(planId) ||
  planId <= 0 ||
  !["efectivo", "transferencia", "tarjeta"].includes(paymentMethod)
) {
  return {
    success: false,
    error: "Datos de pago o método de pago inválidos.",
  };
}

    // Validar que el plan sea mensual, esté activo
    // y pertenezca al gimnasio.
    const [monthlyPlan] = await sql`
      SELECT id
      FROM public.membership_plans
      WHERE id = ${planId}
        AND gym_id = ${session.gymId}
        AND is_active = true
        AND access_mode = 'monthly'
      LIMIT 1
    `;

    if (!monthlyPlan) {
      return {
        success: false,
        error:
          "El plan no es mensual, no está activo o no pertenece al gimnasio.",
      };
    }

    // Registrar el pago de forma atómica en PostgreSQL.
    await sql`
      SELECT public.record_gym_membership_payment(
        ${session.gymId},
        ${memberId},
        ${planId},
        ${paymentMethod},
        ${transactionId},
        ${notes}
      ) AS payment_id
    `;

    revalidatePath("/admin/pagos");
    revalidatePath("/admin/miembros");
    revalidatePath("/admin/reportes");

    return { success: true };

  } catch (error) {
    console.error(
      "Error exacto al registrar cobro:",
      error
    );

    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Error de base de datos al registrar el pago.",
    };
  }
}

// Flexible in-person payments use the authenticated API; monthly payments remain separate.
export async function createFlexibleInPersonPayment(formData: FormData) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "payments");
    if (process.env.ENABLE_FLEXIBLE_PASS_SALES !== "true") {
      return { success: false, error: "La venta de pases flexibles está deshabilitada." };
    }

    const memberIdRaw = String(formData.get("memberId") ?? "");
    const planIdRaw = String(formData.get("planId") ?? "");
    const method = String(formData.get("paymentMethod") ?? "");
    const transactionId = String(formData.get("transactionId") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim();
    if (!/^[1-9]\d*$/.test(memberIdRaw) || !/^[1-9]\d*$/.test(planIdRaw) ||
        !Number.isSafeInteger(Number(memberIdRaw)) || !Number.isSafeInteger(Number(planIdRaw)) ||
        !["cash", "transfer"].includes(method) ||
        !transactionId || transactionId.length > 120 || notes.length > 1000) {
      return { success: false, error: "Completá correctamente socio, pack, método y referencia única." };
    }

    // Read the price from the authenticated tenant's database, not from the browser.
    const [plan] = await sql`
      SELECT price FROM membership_plans
      WHERE id = ${Number(planIdRaw)} AND gym_id = ${session.gymId}
        AND is_active = true AND access_mode IN ('entry_pack', 'fixed_days')
    `;
    if (!plan || !Number.isFinite(Number(plan.price)) || Number(plan.price) <= 0) {
      return { success: false, error: "El pase no está disponible para venta." };
    }

    // Inform the cashier before charging; the database function remains the
    // authoritative concurrency guard against overlapping subscriptions.
    const [existing] = await sql`
      SELECT s.id, s.status, s.end_date
      FROM subscriptions s
      JOIN members m ON m.id = s.member_id
      WHERE s.member_id = ${Number(memberIdRaw)}
        AND m.gym_id = ${session.gymId}
        AND s.status IN ('active', 'scheduled')
      ORDER BY s.end_date DESC
      LIMIT 1
    `;
    if (existing) {
      const endDate = String(existing.end_date ?? "").slice(0, 10);
      return {
        success: false,
        error: `El socio ya tiene una suscripción ${existing.status === "scheduled" ? "programada" : "activa"} (N.º ${existing.id}, vence ${endDate}). No registres otro cobro. Si el pase ya venció, verificá primero la actualización de estados.`,
      };
    }

    const response = await fetch(apiUrl("/memberships/payments/flexible-in-person"), {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({
        gymId: session.gymId,
        memberId: Number(memberIdRaw),
        planId: Number(planIdRaw),
        paymentMethod: method,
        transactionId,
        amount: Number(plan.price),
        notes,
      }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return { success: false, error: data.error || "No se pudo registrar el cobro." };
    }
    revalidatePath("/admin/pagos");
    revalidatePath("/admin/miembros");
    return { success: true, paymentId: String(data.payment_id), subscriptionId: String(data.subscription_id) };
  } catch (error) {
    console.error("Error al registrar pase flexible:", error);
    return { success: false, error: error instanceof Error ? error.message : "Error al registrar el pase." };
  }
}

export async function createMercadoPagoPreferenceAction(
  memberId: number,
  planId: number
) {
  try {
    const session = await requireTenantSession();

    if (!["admin", "member"].includes(session.role)) {
      return {
        success: false,
        error: "No tenés permisos para generar este cobro.",
      };
    }

    if (session.role === "admin") await requireModuleAccess(session, "payments");

    if (!Number.isFinite(planId) || planId <= 0) {
      return { success: false, error: "Plan inválido." };
    }

    let effectiveMemberId = memberId;

    if (session.role === "member") {
      const [ownMember] = await sql`
        SELECT id
        FROM members
        WHERE user_id = ${session.id}
          AND gym_id = ${session.gymId}
        LIMIT 1
      `;

      if (!ownMember) {
        return {
          success: false,
          error: "No se encontró tu perfil de socio.",
        };
      }

      effectiveMemberId = Number(ownMember.id);
    } else if (!Number.isFinite(memberId) || memberId <= 0) {
      return { success: false, error: "Miembro inválido." };
    }

    const response = await fetch(apiUrl("/payments/create-preference"), {
      method: "POST",
      headers: await getApiAuthHeaders(),
      body: JSON.stringify({ memberId: effectiveMemberId, planId }),
      cache: "no-store",
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
  return {
    success: false,
    code: typeof data.code === "string" ? data.code : undefined,
    error: data.error || "No se pudo generar la preferencia de pago.",
  };
}

    return {
      success: true,
      id: data.id,
      init_point: data.init_point,
      sandbox_init_point: data.sandbox_init_point,
      checkout_url: data.checkout_url,
      checkout_mode: data.checkout_mode,
    };
  } catch (error) {
    console.error("Error al generar preferencia de Mercado Pago:", error);
    return {
      success: false,
      error: "Error al conectar con el servicio de pagos.",
    };
  }
}

export async function getPaymentsHistory() {
  try {
    const session = await requireTenantSession();
    await requireModuleAccess(session, "payments");

    const payments = await sql`
      SELECT
        p.id,
        p.amount,
        p.payment_method,
        p.transaction_id,
        p.status,
        (p.payment_date AT TIME ZONE 'UTC') AS payment_date,
        p.notes,
        m.first_name,
        m.last_name,
        COALESCE(m.dni, 'Sin DNI') AS dni,
        mp.name AS plan_name
      FROM payments p
      JOIN members m ON p.member_id = m.id
      LEFT JOIN subscriptions s ON p.subscription_id = s.id
      LEFT JOIN membership_plans mp ON s.plan_id = mp.id
      WHERE m.gym_id = ${session.gymId}
      ORDER BY p.payment_date DESC
      LIMIT 100
    `;

    return payments;
  } catch (error) {
    console.error("Error al obtener pagos:", error);
    return [];
  }
}
// ==================== KIVRA SAAS / SUPERADMIN ====================

async function requireSuperAdminSession() {
  const session = await getSession();

  if (!session || session.role !== "superadmin") {
    throw new Error("No autorizado.");
  }

  return session;
}

export async function getSaaSPlansAction() {
  try {
    await requireSuperAdminSession();

    const plans = await sql`
      SELECT
        id,
        name,
        description,
        monthly_price,
        max_members,
        max_trainers,
        status,
        created_at,
        updated_at
      FROM saas_plans
      ORDER BY id ASC
    `;

    return { success: true, data: plans };
  } catch (error) {
    console.error("Error al obtener planes SaaS:", error);
    return { success: false, data: [], error: "No se pudieron cargar los planes SaaS." };
  }
}

export async function createSaaSPlanAction(input: {
  name: string;
  description?: string;
  monthlyPrice?: number | null;
  maxMembers?: number | null;
  maxTrainers?: number | null;
  status?: "draft" | "active" | "archived";
}) {
  try {
    const session = await requireSuperAdminSession();

    const name = input.name?.trim();
    if (!name) {
      return { success: false, error: "El nombre del plan es obligatorio." };
    }

    const status = input.status || "draft";
    if (!["draft", "active", "archived"].includes(status)) {
      return { success: false, error: "Estado de plan inválido." };
    }

    const monthlyPrice =
      input.monthlyPrice == null || Number.isNaN(Number(input.monthlyPrice))
        ? null
        : Number(input.monthlyPrice);

    const maxMembers =
      input.maxMembers == null || Number.isNaN(Number(input.maxMembers))
        ? null
        : Math.max(0, Math.trunc(Number(input.maxMembers)));

    const maxTrainers =
      input.maxTrainers == null || Number.isNaN(Number(input.maxTrainers))
        ? null
        : Math.max(0, Math.trunc(Number(input.maxTrainers)));

    const [plan] = await sql`
      INSERT INTO saas_plans (
        name,
        description,
        monthly_price,
        max_members,
        max_trainers,
        status,
        created_at,
        updated_at
      )
      VALUES (
        ${name},
        ${input.description?.trim() || null},
        ${monthlyPrice},
        ${maxMembers},
        ${maxTrainers},
        ${status},
        NOW(),
        NOW()
      )
      RETURNING *
    `;

    await sql`
      INSERT INTO saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        details
      )
      VALUES (
        ${session.id},
        'saas_plan_created',
        'saas_plan',
        ${String(plan.id)},
        ${JSON.stringify({ name: plan.name, status: plan.status })}::jsonb
      )
    `;

    revalidatePath("/admin/planes-saas");
    revalidatePath("/admin/actividad");

    return { success: true, data: plan };
  } catch (error: any) {
    console.error("Error al crear plan SaaS:", error);

    if (error?.code === "23505") {
      return { success: false, error: "Ya existe un plan SaaS con ese nombre." };
    }

    return { success: false, error: "No se pudo crear el plan SaaS." };
  }
}

export async function updateSaaSPlanAction(
  id: number,
  input: {
    name: string;
    description?: string;
    monthlyPrice?: number | null;
    maxMembers?: number | null;
    maxTrainers?: number | null;
    status: "draft" | "active" | "archived";
  }
) {
  try {
    const session = await requireSuperAdminSession();

    if (!Number.isFinite(id) || id <= 0) {
      return { success: false, error: "Plan inválido." };
    }

    const name = input.name?.trim();
    if (!name) {
      return { success: false, error: "El nombre del plan es obligatorio." };
    }

    if (!["draft", "active", "archived"].includes(input.status)) {
      return { success: false, error: "Estado de plan inválido." };
    }

    const monthlyPrice =
      input.monthlyPrice == null || Number.isNaN(Number(input.monthlyPrice))
        ? null
        : Number(input.monthlyPrice);

    const maxMembers =
      input.maxMembers == null || Number.isNaN(Number(input.maxMembers))
        ? null
        : Math.max(0, Math.trunc(Number(input.maxMembers)));

    const maxTrainers =
      input.maxTrainers == null || Number.isNaN(Number(input.maxTrainers))
        ? null
        : Math.max(0, Math.trunc(Number(input.maxTrainers)));

    const [plan] = await sql`
      UPDATE saas_plans
      SET
        name = ${name},
        description = ${input.description?.trim() || null},
        monthly_price = ${monthlyPrice},
        max_members = ${maxMembers},
        max_trainers = ${maxTrainers},
        status = ${input.status},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    if (!plan) {
      return { success: false, error: "Plan SaaS no encontrado." };
    }

    await sql`
      INSERT INTO saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        details
      )
      VALUES (
        ${session.id},
        'saas_plan_updated',
        'saas_plan',
        ${String(id)},
        ${JSON.stringify({ name: plan.name, status: plan.status })}::jsonb
      )
    `;

    revalidatePath("/admin/planes-saas");
    revalidatePath("/admin/actividad");

    return { success: true, data: plan };
  } catch (error: any) {
    console.error("Error al actualizar plan SaaS:", error);

    if (error?.code === "23505") {
      return { success: false, error: "Ya existe otro plan SaaS con ese nombre." };
    }

    return { success: false, error: "No se pudo actualizar el plan SaaS." };
  }
}


export async function getGymSaaSSubscriptionsAction() {
  try {
    await requireSuperAdminSession();

    const subscriptions = await sql`
      SELECT
        gss.id,
        gss.gym_id,
        gss.plan_id,
        gss.status,
        gss.started_at,
        gss.current_period_start,
        gss.current_period_end,
        gss.next_billing_date,
        gss.price_override,
        sp.name AS plan_name,
        sp.monthly_price
      FROM gym_saas_subscriptions gss
      JOIN saas_plans sp ON sp.id = gss.plan_id
      ORDER BY gss.gym_id ASC
    `;

    return { success: true, data: subscriptions };
  } catch (error) {
    console.error("Error al obtener suscripciones SaaS:", error);
    return {
      success: false,
      data: [],
      error: "No se pudieron cargar las suscripciones SaaS.",
    };
  }
}

export async function assignGymSaaSPlanAction(
  gymId: number,
  planId: number,
  status: "trial" | "active" | "past_due" | "cancelled" = "active"
) {
  try {
    const session = await requireSuperAdminSession();

    if (!Number.isFinite(gymId) || gymId <= 0 || !Number.isFinite(planId) || planId <= 0) {
      return { success: false, error: "Gimnasio o plan inválido." };
    }

    if (!["trial", "active", "past_due", "cancelled"].includes(status)) {
      return { success: false, error: "Estado de suscripción inválido." };
    }

    const [gym] = await sql`
      SELECT id, name
      FROM gyms
      WHERE id = ${gymId}
      LIMIT 1
    `;

    if (!gym) {
      return { success: false, error: "Gimnasio no encontrado." };
    }

    const [plan] = await sql`
      SELECT id, name, monthly_price, status
      FROM saas_plans
      WHERE id = ${planId}
      LIMIT 1
    `;

    if (!plan) {
      return { success: false, error: "Plan SaaS no encontrado." };
    }

    if (plan.status !== "active") {
      return { success: false, error: "Solo podés asignar planes SaaS activos." };
    }

    // No sobrescribir el período de una suscripción existente.
    // Los cambios de plan se programarán para el siguiente ciclo mediante un flujo separado.
    const [currentSubscription] = await sql`
      SELECT id, plan_id, status, current_period_start, current_period_end
      FROM gym_saas_subscriptions
      WHERE gym_id = ${gymId}
      LIMIT 1
    `;

    if (currentSubscription) {
      if (Number(currentSubscription.plan_id) === planId) {
        return { success: false, error: "Este gimnasio ya tiene asignado ese plan SaaS." };
      }
      return {
        success: false,
        error: "Este gimnasio ya tiene una suscripción. Para proteger el período vigente y las facturas emitidas, el cambio de plan debe programarse para el próximo ciclo.",
      };
    }

    const [subscription] = await sql`
      INSERT INTO gym_saas_subscriptions (
        gym_id,
        plan_id,
        status,
        started_at,
        current_period_start,
        current_period_end,
        next_billing_date,
        created_at,
        updated_at
      )
      VALUES (
        ${gymId},
        ${planId},
        ${status},
        NOW(),
        CURRENT_DATE,
        CURRENT_DATE + INTERVAL '1 month',
        CURRENT_DATE + INTERVAL '1 month',
        NOW(),
        NOW()
      )
      ON CONFLICT (gym_id)
      DO UPDATE SET
        plan_id = EXCLUDED.plan_id,
        status = EXCLUDED.status,
        current_period_start = CURRENT_DATE,
        current_period_end = CURRENT_DATE + INTERVAL '1 month',
        next_billing_date = CURRENT_DATE + INTERVAL '1 month',
        updated_at = NOW()
      RETURNING *
    `;

    await sql`
      INSERT INTO saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
      )
      VALUES (
        ${session.id},
        'gym_saas_plan_assigned',
        'gym_saas_subscription',
        ${String(subscription.id)},
        ${gymId},
        ${JSON.stringify({
          gymName: gym.name,
          planName: plan.name,
          status,
        })}::jsonb
      )
    `;

    revalidatePath("/admin/gimnasios");
    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/actividad");

    return { success: true, data: subscription };
  } catch (error) {
    console.error("Error al asignar plan SaaS al gimnasio:", error);
    return { success: false, error: "No se pudo asignar el plan SaaS." };
  }
}



export async function scheduleGymSaaSPlanChangeAction(gymId: number, newPlanId: number) {
  try {
    const session = await requireSuperAdminSession();
    if (!Number.isSafeInteger(gymId) || gymId <= 0 || !Number.isSafeInteger(newPlanId) || newPlanId <= 0) {
      return { success: false, error: "Gimnasio o plan inválido." };
    }

    const [plan] = await sql`
      SELECT id, name, monthly_price FROM saas_plans
      WHERE id = ${newPlanId} AND status = 'active' LIMIT 1
    `;
    if (!plan || plan.monthly_price == null || Number(plan.monthly_price) <= 0) {
      return { success: false, error: "El nuevo plan debe estar activo y tener un precio válido." };
    }

    // Actualización condicional atómica: nunca cambia plan_id ni las fechas del ciclo actual.
    const [scheduled] = await sql`
      UPDATE gym_saas_subscriptions
      SET pending_plan_id = ${newPlanId},
          pending_plan_effective_date = current_period_end,
          updated_at = NOW()
      WHERE gym_id = ${gymId}
        AND plan_id <> ${newPlanId}
        AND status = 'active'
        AND current_period_end > CURRENT_DATE
        AND pending_plan_id IS NULL
      RETURNING id, gym_id, plan_id, current_period_end, pending_plan_effective_date
    `;

    if (!scheduled) {
      return {
        success: false,
        error: "No se pudo programar el cambio: verificá que exista una suscripción activa, sin otro cambio pendiente, y con período vigente.",
      };
    }

    try {
      await sql`
        INSERT INTO saas_audit_log (actor_user_id, action, entity_type, entity_id, gym_id, details)
        VALUES (
          ${session.id}, 'gym_saas_plan_change_scheduled', 'gym_saas_subscription',
          ${String(scheduled.id)}, ${gymId},
          ${JSON.stringify({
            previousPlanId: Number(scheduled.plan_id),
            newPlanId,
            newPlanName: plan.name,
            effectiveDate: scheduled.pending_plan_effective_date,
          })}::jsonb
        )
      `;
    } catch (auditError) {
      console.error("Cambio de plan programado, pero falló su auditoría:", auditError);
    }

    revalidatePath("/admin/gimnasios");
    revalidatePath(`/admin/gimnasios/${gymId}`);
    revalidatePath("/admin/actividad");
    return { success: true, data: scheduled };
  } catch (error) {
    console.error("Error al programar cambio de plan SaaS:", error);
    return { success: false, error: "No se pudo programar el cambio. Verificá que la migración de Neon esté aplicada." };
  }
}


export async function getSaaSBillingOverviewAction() {
  try {
    await requireSuperAdminSession();

    const [subscriptions, invoices] = await Promise.all([
      sql`
        SELECT
          gss.id,
          gss.gym_id,
          g.name AS gym_name,
          g.slug AS gym_slug,
          gss.plan_id,
          sp.name AS plan_name,
          COALESCE(gss.price_override, sp.monthly_price) AS effective_price,
          gss.status,
          gss.current_period_start,
          gss.current_period_end,
          gss.next_billing_date
        FROM gym_saas_subscriptions gss
        JOIN gyms g ON g.id = gss.gym_id
        JOIN saas_plans sp ON sp.id = gss.plan_id
        ORDER BY g.name ASC
      `,
      sql`
        SELECT
          i.id,
          i.gym_id,
          g.name AS gym_name,
          i.subscription_id,
          sp.name AS plan_name,
          i.period_start,
          i.period_end,
          i.amount,
          i.status,
          i.due_date,
          i.paid_at,
          i.external_reference,
          i.created_at,
          pd.payment_method,
          pd.payment_reference
        FROM saas_invoices i
        JOIN gyms g ON g.id = i.gym_id
        LEFT JOIN gym_saas_subscriptions gss
          ON gss.id = i.subscription_id
        LEFT JOIN saas_plans sp
          ON sp.id = gss.plan_id
        LEFT JOIN public.saas_invoice_payment_details pd
          ON pd.invoice_id = i.id
          AND pd.gym_id = i.gym_id
        ORDER BY i.created_at DESC
      `,
    ]);

    return { success: true, subscriptions, invoices };
  } catch (error) {
    console.error("Error al cargar facturación SaaS:", error);

    return {
      success: false,
      subscriptions: [],
      invoices: [],
      error: "No se pudo cargar la facturación SaaS.",
    };
  }
}

export async function generateSaaSInvoiceAction(subscriptionId: number) {
  try {
    const session = await requireSuperAdminSession();

    if (!Number.isFinite(subscriptionId) || subscriptionId <= 0) {
      return { success: false, error: "Suscripción inválida." };
    }

    const [subscription] = await sql`
      SELECT
        gss.id,
        gss.gym_id,
        g.name AS gym_name,
        gss.current_period_start,
        gss.current_period_end,
        gss.next_billing_date,
        COALESCE(gss.price_override, sp.monthly_price) AS effective_price,
        sp.name AS plan_name
      FROM gym_saas_subscriptions gss
      JOIN gyms g ON g.id = gss.gym_id
      JOIN saas_plans sp ON sp.id = gss.plan_id
      WHERE gss.id = ${subscriptionId}
      LIMIT 1
    `;

    if (!subscription) {
      return { success: false, error: "Suscripción SaaS no encontrada." };
    }

    const amount = Number(subscription.effective_price);

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        success: false,
        error: "El plan no tiene un precio mensual válido para facturar.",
      };
    }

    const existing = await sql`
      SELECT id
      FROM saas_invoices
      WHERE subscription_id = ${subscriptionId}
        AND period_start = ${subscription.current_period_start}
        AND period_end = ${subscription.current_period_end}
        AND status <> 'cancelled'
      LIMIT 1
    `;

    if (existing.length > 0) {
      return {
        success: false,
        error: "Ya existe una factura para el período actual.",
      };
    }

    const [invoice] = await sql`
      INSERT INTO saas_invoices (
        gym_id,
        subscription_id,
        period_start,
        period_end,
        amount,
        status,
        due_date,
        created_at
      )
      VALUES (
        ${subscription.gym_id},
        ${subscriptionId},
        ${subscription.current_period_start},
        ${subscription.current_period_end},
        ${amount},
        'pending',
        (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + COALESCE((SELECT billing_due_days FROM public.saas_settings WHERE id=1),10),
        NOW()
      )
      RETURNING *
    `;

    await sql`
      INSERT INTO saas_audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        gym_id,
        details
      )
      VALUES (
        ${session.id},
        'saas_invoice_generated',
        'saas_invoice',
        ${String(invoice.id)},
        ${subscription.gym_id},
        ${JSON.stringify({
          gymName: subscription.gym_name,
          planName: subscription.plan_name,
          amount,
        })}::jsonb
      )
    `;

    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/actividad");

    return { success: true, data: invoice };
  } catch (error) {
    console.error("Error al generar factura SaaS:", error);
    return { success: false, error: "No se pudo generar la factura SaaS." };
  }
}

export async function createSaaSTestInvoiceAction(subscriptionId: number, amount: number, dueDate: string) {
  try {
    const session = await requireSuperAdminSession();
    if (process.env.VERCEL_ENV !== "preview") {
      return { success: false, error: "Las facturas de prueba solo están habilitadas en Preview." };
    }
    if (!Number.isSafeInteger(subscriptionId) || subscriptionId <= 0 ||
        !Number.isFinite(amount) || amount < 1 || amount > 10000 ||
        Math.round(amount * 100) !== amount * 100 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
        Number.isNaN(Date.parse(dueDate + "T00:00:00Z"))) {
      return { success: false, error: "Revisá el gimnasio, importe (1 a 10.000) y vencimiento." };
    }
    const [subscription] = await sql`
      SELECT id, gym_id FROM public.gym_saas_subscriptions
      WHERE id = ${subscriptionId} AND status = 'active' LIMIT 1
    `;
    if (!subscription) return { success: false, error: "No se encontró una suscripción SaaS activa." };

    const reference = "KIVRA-TEST-UI-" + crypto.randomUUID();
    const [invoice] = await sql`
      INSERT INTO public.saas_invoices
        (gym_id, subscription_id, period_start, period_end, amount, status, due_date, external_reference)
      VALUES
        (${Number(subscription.gym_id)}, ${subscriptionId}, NULL, NULL, ${amount}, 'pending',
         ${dueDate}::date, ${reference})
      RETURNING id
    `;
    await sql`
      INSERT INTO public.saas_audit_log
        (actor_user_id, action, entity_type, entity_id, gym_id, details)
      VALUES
        (${session.id}, 'saas_test_invoice_created', 'saas_invoice', ${String(invoice.id)},
         ${Number(subscription.gym_id)}, ${JSON.stringify({ amount, dueDate, test: true })}::jsonb)
    `;
    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/mi-suscripcion");
    revalidatePath("/admin/actividad");
    return { success: true, invoiceId: Number(invoice.id) };
  } catch (error) {
    console.error("Error al crear factura SaaS de prueba:", error);
    return { success: false, error: "No se pudo crear la factura de prueba." };
  }
}

export async function createSaaSManualInvoiceAction(subscriptionId: number, amount: number, dueDate: string) {
  try {
    const session = await requireSuperAdminSession();
    if (!Number.isSafeInteger(subscriptionId) || subscriptionId <= 0 ||
        !Number.isFinite(amount) || amount < 1 || amount > 100000000 ||
        Math.round(amount * 100) !== amount * 100 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
        Number.isNaN(Date.parse(dueDate + "T00:00:00Z"))) {
      return { success: false, error: "Revisá el gimnasio, importe (1 a 100.000.000) y vencimiento." };
    }
    const [subscription] = await sql`
      SELECT id, gym_id FROM public.gym_saas_subscriptions
      WHERE id = ${subscriptionId} AND status = 'active' LIMIT 1
    `;
    if (!subscription) return { success: false, error: "No se encontró una suscripción SaaS activa." };

    const reference = "KIVRA-MANUAL-" + crypto.randomUUID();
    const [invoice] = await sql`
      INSERT INTO public.saas_invoices
        (gym_id, subscription_id, period_start, period_end, amount, status, due_date, external_reference)
      VALUES
        (${Number(subscription.gym_id)}, ${subscriptionId}, NULL, NULL, ${amount}, 'pending',
         ${dueDate}::date, ${reference})
      RETURNING id
    `;
    await sql`
      INSERT INTO public.saas_audit_log
        (actor_user_id, action, entity_type, entity_id, gym_id, details)
      VALUES
        (${session.id}, 'saas_manual_invoice_created', 'saas_invoice', ${String(invoice.id)},
         ${Number(subscription.gym_id)}, ${JSON.stringify({ amount, dueDate, manual: true })}::jsonb)
    `;
    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/mi-suscripcion");
    revalidatePath("/admin/actividad");
    return { success: true, invoiceId: Number(invoice.id) };
  } catch (error) {
    console.error("Error al crear factura SaaS manual:", error);
    return { success: false, error: "No se pudo crear la factura manual." };
  }
}

export async function reviewSaaSTransferAction(id: string, decision: "approved" | "rejected", notes: string) {
  try {
    const session = await requireSuperAdminSession();
    if (!/^[1-9][0-9]{0,18}$/.test(id) || !["approved", "rejected"].includes(decision) || typeof notes !== "string" || notes.length > 1000 || (decision === "rejected" && !notes.trim())) {
      return { success: false, error: "Datos de revisión inválidos." };
    }
    const [result] = await sql`SELECT public.review_kivra_saas_transfer(${id}::bigint, ${session.id}::integer, ${decision}::text, ${notes.trim()}::text) AS reviewed`;
    if (!result?.reviewed) return { success: false, error: "La transferencia ya fue revisada o la factura no admite esta operación." };
    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/actividad");
    return { success: true };
  } catch (error) {
    console.error("Error al revisar transferencia SaaS:", error);
    return { success: false, error: "No se pudo revisar la transferencia." };
  }
}

export async function registerSaaSCashPaymentAction(
  input: {
    invoiceId: number;
    receiptReference: string;
    notes: string;
    confirmed: boolean;
  }
) {
  try {
    const session = await requireSuperAdminSession();

    if (
      !input ||
      !Number.isSafeInteger(input.invoiceId) ||
      input.invoiceId <= 0 ||
      input.invoiceId > 2147483647 ||
      typeof input.receiptReference !== "string" ||
      typeof input.notes !== "string" ||
      input.confirmed !== true
    ) {
      return {
        success: false,
        error: "Datos del pago en efectivo inválidos.",
      };
    }

    const reference = input.receiptReference.trim();
    const notes = input.notes.trim();

    if (
      reference.length > 120 ||
      notes.length < 1 ||
      notes.length > 1000
    ) {
      return {
        success: false,
        error: "Revisá la referencia y las observaciones.",
      };
    }

    const [result] = await sql`
      SELECT public.register_kivra_saas_cash_payment(
        ${input.invoiceId}::integer,
        ${session.id}::integer,
        ${reference || null}::text,
        ${notes}::text
      ) AS credited
    `;

    if (result?.credited !== true) {
      return {
        success: false,
        error:
          "No se pudo acreditar el efectivo. " +
          "Verificá el estado de la factura y los pagos existentes.",
      };
    }

    revalidatePath("/admin/facturacion");
    revalidatePath("/admin/actividad");
    revalidatePath("/admin/mi-suscripcion");
    revalidatePath("/admin/mi-suscripcion/pendientes");
    revalidatePath("/admin/mi-suscripcion/historial");

    return { success: true };

  } catch (error) {
    console.error("Error al registrar pago SaaS en efectivo:", error);

    return {
      success: false,
      error: "No se pudo registrar el pago en efectivo.",
    };
  }
}

export async function getSaaSAuditLogAction(limit: number = 100) {
  try {
    await requireSuperAdminSession();

    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 100, 1), 250);

    const events = await sql`
      SELECT
        l.id,
        l.actor_user_id,
        u.email AS actor_email,
        l.action,
        l.entity_type,
        l.entity_id,
        l.gym_id,
        g.name AS gym_name,
        l.details,
        l.created_at
      FROM saas_audit_log l
      LEFT JOIN users u ON u.id = l.actor_user_id
      LEFT JOIN gyms g ON g.id = l.gym_id
      ORDER BY l.created_at DESC
      LIMIT ${safeLimit}
    `;

    return { success: true, data: events };
  } catch (error) {
    console.error("Error al obtener actividad SaaS:", error);
    return {
      success: false,
      data: [],
      error: "No se pudo cargar el historial de actividad.",
    };
  }
}


export async function setMemberTrainerFromAdmin(memberId: number, trainerId: number | null) {
  try {
    const session = await requireGymAdminSession();
    await requireModuleAccess(session, "members");
    if (!Number.isSafeInteger(memberId) || memberId <= 0 ||
      (trainerId !== null && (!Number.isSafeInteger(trainerId) || trainerId <= 0))) {
      return { success: false, error: "Datos de asignación inválidos" };
    }
    if (trainerId !== null) {
      const matches = await sql`
        SELECT id FROM trainers WHERE id = ${trainerId}
          AND gym_id = ${session.gymId} AND is_active IS DISTINCT FROM FALSE LIMIT 1`;
      if (!matches.length) return { success: false, error: "Entrenador no disponible en este gimnasio" };
    }
    const result = await sql`
      WITH updated AS (
        UPDATE members SET trainer_id = ${trainerId}, updated_at = NOW()
        WHERE id = ${memberId} AND gym_id = ${session.gymId}
        RETURNING id
      ),
      removed AS (
        DELETE FROM trainer_members tm USING updated u
        WHERE tm.member_id = u.id AND (${trainerId}::integer IS NULL OR tm.trainer_id <> ${trainerId})
        RETURNING tm.member_id
      ),
      assigned AS (
        INSERT INTO trainer_members (trainer_id, member_id)
        SELECT ${trainerId}::integer, u.id FROM updated u WHERE ${trainerId}::integer IS NOT NULL
        ON CONFLICT (trainer_id, member_id) DO NOTHING
        RETURNING member_id
      )
      SELECT id FROM updated
    `;
    if (!result.length) return { success: false, error: "Alumno no encontrado en este gimnasio" };
    revalidatePath(`/admin/miembros/${memberId}`);
    revalidatePath("/trainer/alumnos");
    return { success: true };
  } catch (error) {
    console.error("Error assigning trainer to member:", error);
    return { success: false, error: "No se pudo asignar el entrenador" };
  }
}


export async function getMemberAssignedTrainer(memberId: number) {
  const session = await requireTenantSession();
    await requireModuleAccess(session, "members");
  const rows = await sql`
    SELECT t.id, t.first_name, t.last_name, t.specialization, t.is_active
    FROM members m
    JOIN trainers t ON t.id = m.trainer_id AND t.gym_id = m.gym_id
    WHERE m.id = ${memberId} AND m.gym_id = ${session.gymId}
    LIMIT 1
  `;
  if (!rows.length) return null;
  return {
    id: Number(rows[0].id),
    first_name: String(rows[0].first_name),
    last_name: String(rows[0].last_name),
    specialization: rows[0].specialization ? String(rows[0].specialization) : null,
    is_active: rows[0].is_active !== false,
  };
}


export async function getMemberPaymentAvailabilityAction(): Promise<{
  available: boolean;
}> {
  try {
    const session = await requireTenantSession();

    if (session.role !== "member" || session.gymId == null) {
      return { available: false };
    }

    const config = getMercadoPagoOAuthConfig();

    const response = await fetch(
  apiUrl("/mercadopago/payment-availability"),
      {
        method: "GET",
        headers: await getApiAuthHeaders(),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!response.ok) {
      return { available: false };
    }

    const result = await response.json();

    return {
      available:
        result?.success === true &&
        result?.available === true,
    };
  } catch {
    return { available: false };
  }
}

export async function getMercadoPagoConnectionStatusAction(): Promise<{
  status:
    | "not_connected"
    | "connected"
    | "reauthorization_required"
    | "unavailable";
}> {
  try {
    const session = await requireGymAdminSession();

    await requireModuleAccess(session, "payments");

    const config = getMercadoPagoOAuthConfig();

    const response = await fetch(
      `${config.apiOrigin}/api/mercadopago/connection-status`,
      {
        method: "GET",
        headers: await getApiAuthHeaders(),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      }
    );

    if (!response.ok) {
      return { status: "unavailable" };
    }

    const result = await response.json();

    if (result?.success !== true) {
      return { status: "unavailable" };
    }

    switch (result.status) {
      case "not_connected":
      case "connected":
      case "reauthorization_required":
      case "unavailable":
        return { status: result.status };

      default:
        return { status: "unavailable" };
    }
  } catch {
    return { status: "unavailable" };
  }
}
export async function disconnectMercadoPagoAction(): Promise<{
  success: boolean;
  code?: string;
  error?: string;
}> {
  try {
    const session = await requireGymAdminSession();

    await requireModuleAccess(session, "payments");

    const config = getMercadoPagoOAuthConfig();

    const response = await fetch(
      `${config.apiOrigin}/api/mercadopago/disconnect`,
      {
        method: "POST",
        headers: await getApiAuthHeaders(),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      }
    );

    const result = await response.json().catch(() => null);

    if (
      response.ok &&
      result?.success === true &&
      result?.status === "not_connected" &&
      [
        "DISCONNECTED",
        "ALREADY_DISCONNECTED",
        "NOT_CONNECTED",
      ].includes(result.code)
    ) {
      return {
        success: true,
        code: result.code,
      };
    }

    if (
      response.status === 409 &&
      result?.code === "PENDING_ORDERS"
    ) {
      return {
        success: false,
        code: "PENDING_ORDERS",
        error:
          "Existen órdenes pendientes de pago o revisión. Resolvelas antes de desconectar Mercado Pago.",
      };
    }
    if (
      response.status === 409 &&
      result?.code === "PENDING_ORDERS"
    ) {
      return {
        success: false,
        code: "PENDING_ORDERS",
        error:
          "Existen órdenes pendientes de pago o revisión. Resolvelas antes de desconectar Mercado Pago.",
      };
    }

    if (
      response.status === 409 &&
      result?.code === "PENDING_PREFERENCES"
    ) {
      return {
        success: false,
        code: "PENDING_PREFERENCES",
        error:
          "Existen operaciones de pago pendientes de confirmación o revisión. Resolvelas antes de desconectar Mercado Pago.",
      };
    }

    return {
      success: false,
      code: "MP_DISCONNECT_ERROR",
      error:
        "No se pudo confirmar la desconexión. Verificá el estado de la cuenta.",
    };

  } catch {
    return {
      success: false,
      code: "MP_DISCONNECT_UNAVAILABLE",
      error:
        "No se pudo confirmar la operación. Verificá la conexión antes de reintentar.",
    };
  }
}