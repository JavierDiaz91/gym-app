"use server";

import { sql } from "@/lib/db";
import { getSession } from "@/app/actions";
import { revalidatePath } from "next/cache";

const dimensions = [
  "discipline",
  "objective",
  "level",
  "audience",
] as const;

type Dimension = (typeof dimensions)[number];

async function gym() {
  const session = await getSession();

  if (
    !session ||
    session.role !== "admin" ||
    !Number.isSafeInteger(Number(session.gymId)) ||
    Number(session.gymId) <= 0
  ) {
    throw new Error("No autorizado");
  }

  const [access] = await sql`
    SELECT public.kivra_gym_module_enabled(
      ${session.gymId}::integer,
      'categories',
      'admin'
    ) AS enabled
  `;

  if (access?.enabled !== true) {
    throw new Error("Módulo deshabilitado");
  }

  return Number(session.gymId);
}

function refreshCategories() {
  revalidatePath("/admin/categorias");
  revalidatePath("/trainer/rutinas/planes");
  revalidatePath("/trainer/mis-categorias");
}

export async function listGymCategories() {
  const gymId = await gym();

  const rows = await sql`
    SELECT
      c.id,
      c.dimension,
      c.slug,
      c.label,
      c.gym_id,
      CASE
        WHEN c.gym_id IS NULL
          THEN COALESCE(p.is_enabled, FALSE)
        ELSE c.is_active
      END AS enabled
    FROM training_categories c
    LEFT JOIN training_category_preferences p
      ON p.category_id = c.id
      AND p.gym_id = ${gymId}
    WHERE c.trainer_id IS NULL
      AND (
        (c.gym_id IS NULL AND c.is_active = TRUE)
        OR c.gym_id = ${gymId}
      )
    ORDER BY
      c.dimension,
      c.gym_id NULLS FIRST,
      c.label
  `;

  return rows.map((row) => ({
    id: Number(row.id),
    dimension: String(row.dimension),
    slug: String(row.slug),
    label: String(row.label),
    global: row.gym_id == null,
    enabled: row.enabled === true,
  }));
}

export async function createGymCategory(
  dimensionInput: string | string[],
  label: string
) {
  try {
    const gymId = await gym();

    const selected = Array.isArray(dimensionInput)
      ? [...new Set(dimensionInput)]
      : [dimensionInput];

    if (
      selected.length === 0 ||
      selected.length > dimensions.length ||
      selected.some(
        (dimension) =>
          !dimensions.includes(dimension as Dimension)
      )
    ) {
      return {
        error: "Seleccioná al menos un grupo válido.",
      };
    }

    if (typeof label !== "string") {
      return { error: "Nombre inválido." };
    }

    const clean = label.trim().replace(/\s+/g, " ");

    if (clean.length < 2 || clean.length > 80) {
      return {
        error: "El nombre debe tener entre 2 y 80 caracteres.",
      };
    }

    const slug = clean
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    if (!slug) {
      return { error: "Nombre inválido." };
    }

    await sql`
      INSERT INTO training_categories (
        gym_id,
        trainer_id,
        dimension,
        slug,
        label,
        is_active
      )
      SELECT
        ${gymId},
        NULL,
        selected.dimension,
        ${slug},
        ${clean},
        TRUE
      FROM jsonb_array_elements_text(
        ${JSON.stringify(selected)}::jsonb
      ) AS selected(dimension)
    `;

    refreshCategories();

    return {
      success: true,
      created: selected.length,
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      return {
        error:
          "La categoría ya existe en uno de los grupos seleccionados. No se creó ninguna categoría nueva.",
      };
    }

    console.error(
      "Error creando categorías del gimnasio",
      error
    );

    return {
      error: "No se pudieron crear las categorías.",
    };
  }
}

export async function updateGymCategory(
  categoryId: number,
  enabled: boolean,
  label?: string
) {
  try {
    const gymId = await gym();

    if (
      !Number.isSafeInteger(categoryId) ||
      categoryId <= 0 ||
      typeof enabled !== "boolean"
    ) {
      return { error: "Categoría inválida." };
    }

    const [category] = await sql`
      SELECT gym_id
      FROM training_categories
      WHERE id = ${categoryId}
        AND trainer_id IS NULL
        AND (
          (gym_id IS NULL AND is_active = TRUE)
          OR gym_id = ${gymId}
        )
    `;

    if (!category) {
      return { error: "Categoría no disponible." };
    }

    if (category.gym_id == null) {
      if (label !== undefined) {
        return {
          error: "Las categorías generales no pueden editarse.",
        };
      }

      const rows = await sql`
        INSERT INTO training_category_preferences (
          gym_id,
          category_id,
          is_enabled
        )
        SELECT
          ${gymId},
          id,
          ${enabled}
        FROM training_categories
        WHERE id = ${categoryId}
          AND gym_id IS NULL
          AND trainer_id IS NULL
          AND is_active = TRUE
        ON CONFLICT (gym_id, category_id)
        DO UPDATE SET
          is_enabled = EXCLUDED.is_enabled
        RETURNING category_id
      `;

      if (!rows.length) {
        return { error: "Categoría no disponible." };
      }
    } else {
      if (
        label !== undefined &&
        typeof label !== "string"
      ) {
        return { error: "Nombre inválido." };
      }

      const name = label?.trim().replace(/\s+/g, " ");

      if (
        name !== undefined &&
        (name.length < 2 || name.length > 80)
      ) {
        return { error: "Nombre inválido." };
      }

      const rows = await sql`
        UPDATE training_categories
        SET
          is_active = ${enabled},
          label = COALESCE(${name ?? null}, label)
        WHERE id = ${categoryId}
          AND gym_id = ${gymId}
          AND trainer_id IS NULL
        RETURNING id
      `;

      if (!rows.length) {
        return { error: "Categoría no disponible." };
      }
    }

    refreshCategories();

    return { success: true };
  } catch (error) {
    console.error("Error actualizando categoría", error);

    return {
      error: "No se pudo actualizar la categoría.",
    };
  }
}

export async function saveGymCategoryPreferences(
  enabledIds: number[]
) {
  try {
    const gymId = await gym();

    if (
      !Array.isArray(enabledIds) ||
      enabledIds.length > 1000 ||
      enabledIds.some(
        (id) => !Number.isSafeInteger(id) || id <= 0
      )
    ) {
      return { error: "Selección inválida." };
    }

    const ids = [...new Set(enabledIds)];

    const [result] = await sql`
      WITH selected AS (
        SELECT value::bigint AS id
        FROM jsonb_array_elements_text(
          ${JSON.stringify(ids)}::jsonb
        )
      ),
      catalog AS (
        SELECT id
        FROM training_categories
        WHERE gym_id IS NULL
          AND trainer_id IS NULL
          AND is_active = TRUE
      ),
      validation AS (
        SELECT NOT EXISTS (
          SELECT 1
          FROM selected s
          WHERE NOT EXISTS (
            SELECT 1
            FROM catalog c
            WHERE c.id = s.id
          )
        ) AS valid
      ),
      saved AS (
        INSERT INTO training_category_preferences (
          gym_id,
          category_id,
          is_enabled
        )
        SELECT
          ${gymId},
          c.id,
          EXISTS (
            SELECT 1
            FROM selected s
            WHERE s.id = c.id
          )
        FROM catalog c
        CROSS JOIN validation v
        WHERE v.valid
        ON CONFLICT (gym_id, category_id)
        DO UPDATE SET
          is_enabled = EXCLUDED.is_enabled
        RETURNING category_id
      )
      SELECT
        v.valid,
        (SELECT COUNT(*) FROM saved) AS saved_count
      FROM validation v
    `;

    if (result?.valid !== true) {
      return {
        error: "La selección contiene categorías no disponibles.",
      };
    }

    refreshCategories();

    return {
      success: true,
      saved: Number(result.saved_count),
    };
  } catch (error) {
    console.error("Error guardando preferencias", error);

    return {
      error: "No se pudo guardar la configuración.",
    };
  }
}
