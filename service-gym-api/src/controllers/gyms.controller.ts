import { Request, Response } from 'express';
import { 
  getAllGyms, 
  getGymById, 
  createGymWithAdmin, 
  toggleGymStatus,
  saveGymSchedulesAndHolidays,
  getGymSchedulesAndHolidays,
  updateGymGeneral
} from '../services/gyms.service';

export class GymsController {
  static async list(req: Request, res: Response) {
    try {
      const gyms = await getAllGyms();
      return res.json({ success: true, data: gyms });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  static async getById(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const gym = await getGymById(Number(id));

      if (!gym) {
        return res.status(404).json({ success: false, error: 'Gimnasio no encontrado' });
      }

      return res.json({ success: true, data: gym });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  static async create(req: Request, res: Response) {
    try {
      const { name, slug, adminEmail, adminPasswordHash, adminFirstName, adminLastName } = req.body;
      
      if (!name || !slug || !adminEmail || !adminPasswordHash) {
        return res.status(400).json({ success: false, error: 'Faltan campos obligatorios' });
      }

      const result = await createGymWithAdmin({
        name,
        slug,
        adminEmail,
        adminPasswordHash,
        adminFirstName,
        adminLastName
      });

      return res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      if (error?.code === "23505") {
        const constraint = String(error.constraint || "");
        const field = constraint.includes("slug")
          ? "Ya existe un gimnasio con ese identificador."
          : constraint.includes("email")
            ? "Ya existe un usuario con ese correo electronico."
            : "Ya existe un gimnasio o usuario con esos datos.";
        return res.status(409).json({ success: false, error: field });
      }
      if (error?.message?.startsWith("Faltan datos") ||
          error?.message?.includes("invalido") ||
          error?.message?.startsWith("La contrasena")) {
        return res.status(400).json({ success: false, error: error.message });
      }
      console.error("Error al crear gimnasio:", error);
      return res.status(500).json({
        success: false,
        error: "No se pudo crear el gimnasio y su administrador.",
      });
    }
  }

  static async update(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name, phone, address, email } = req.body;

    const updatedGym = await updateGymGeneral(Number(id), { name, phone, address, email });

    if (!updatedGym) {
      return res.status(404).json({ success: false, error: 'Gimnasio no encontrado' });
    }

    return res.json({ success: true, data: updatedGym });
  } catch (error: any) {
    console.error("Error en update gym:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

  static async updateStatus(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status) {
        return res.status(400).json({ success: false, error: 'El campo status es requerido' });
      }

      const updated = await toggleGymStatus(Number(id), status);

      if (!updated) {
        return res.status(404).json({ success: false, error: 'Gimnasio no encontrado' });
      }

      return res.json({ success: true, data: updated });
    } catch (error: any) {
      console.error("Error en updateStatus:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  static async getSchedules(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const data = await getGymSchedulesAndHolidays(Number(id));
      
      return res.json({ success: true, data });
    } catch (error: any) {
      console.error("Error en getSchedules:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  static async saveSchedules(req: Request, res: Response) {
  try {
    const gymId = Number(req.params.id);
    const { schedules, holidays } = req.body ?? {};

    if (!Number.isSafeInteger(gymId) || gymId <= 0) {
      return res.status(400).json({
        success: false,
        error: "Identificador de gimnasio inválido.",
      });
    }

    if (
      !Array.isArray(schedules) ||
      schedules.length !== 3 ||
      !Array.isArray(holidays) ||
      holidays.length > 366
    ) {
      return res.status(400).json({
        success: false,
        error: "El formato de horarios o feriados es inválido.",
      });
    }

    const result = await saveGymSchedulesAndHolidays(
      gymId,
      schedules,
      holidays
    );

    return res.json({
      success: true,
      data: result,
    });

  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "";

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

    if (message === "GYM_NOT_ACTIVE") {
      return res.status(403).json({
        success: false,
        error: "El gimnasio no se encuentra activo.",
      });
    }

    if (Object.prototype.hasOwnProperty.call(validationErrors, message)) {
      return res.status(400).json({
        success: false,
        error: validationErrors[message],
      });
    }

    const code = (error as { code?: string } | null)?.code;

    if (code === "22007" || code === "22008") {
      return res.status(400).json({
        success: false,
        error: "La fecha ingresada no es válida.",
      });
    }

    console.error("Error en saveSchedules:", error);

    return res.status(500).json({
      success: false,
      error: "No se pudieron guardar los horarios y feriados.",
    });
  }
}
}