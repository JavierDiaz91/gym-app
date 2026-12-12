
export type MemberProfileInput = {
  first_name: unknown;
  last_name: unknown;
  phone?: unknown;
  dni?: unknown;
  date_of_birth?: unknown;
  gender?: unknown;
  address?: unknown;
  emergency_contact?: unknown;
  emergency_phone?: unknown;
};

export type MemberProfileData = {
  first_name: string;
  last_name: string;
  phone: string | null;
  dni: string | null;
  date_of_birth: string | null;
  gender: string | null;
  address: string | null;
  emergency_contact: string | null;
  emergency_phone: string | null;
};

type ValidationResult =
  | { success: true; data: MemberProfileData }
  | { success: false; error: string };

function normalizeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOptional(value: unknown): string | null {
  return normalizeText(value) || null;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function getArgentinaToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

export function validateMemberProfile(
  input: MemberProfileInput
): ValidationResult {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      error: "Los datos del perfil no son válidos.",
    };
  }

  const fields = [
    input.first_name,
    input.last_name,
    input.phone,
    input.dni,
    input.date_of_birth,
    input.gender,
    input.address,
    input.emergency_contact,
    input.emergency_phone,
  ];

  if (
    fields.some(
      (value) =>
        value !== undefined &&
        value !== null &&
        typeof value !== "string"
    )
  ) {
    return {
      success: false,
      error: "Uno de los datos ingresados tiene un formato inválido.",
    };
  }
  const firstName = normalizeText(input.first_name);
  const lastName = normalizeText(input.last_name);

  const dni =
    normalizeText(input.dni).replace(/[.\s-]/g, "") || null;

  const dateOfBirth = normalizeOptional(input.date_of_birth);
  const gender = normalizeOptional(input.gender);
  const address = normalizeOptional(input.address);
  const phone = normalizeOptional(input.phone);
  const emergencyContact = normalizeOptional(input.emergency_contact);
  const emergencyPhone = normalizeOptional(input.emergency_phone);

  if (!firstName || !lastName) {
    return {
      success: false,
      error: "El nombre y el apellido son obligatorios.",
    };
  }

  if (firstName.length > 100 || lastName.length > 100) {
    return {
      success: false,
      error: "El nombre o apellido supera la longitud permitida.",
    };
  }

  if (dni && !/^\d{7,8}$/.test(dni)) {
    return {
      success: false,
      error: "El DNI debe contener 7 u 8 dígitos.",
    };
  }

  if (dateOfBirth) {
    if (
      !isValidDate(dateOfBirth) ||
      dateOfBirth > getArgentinaToday() ||
      dateOfBirth < "1900-01-01"
    ) {
      return {
        success: false,
        error: "Ingresá una fecha de nacimiento válida.",
      };
    }
  }

  if (phone && phone.length > 20) {
    return {
      success: false,
      error: "El teléfono supera la longitud permitida.",
    };
  }

  if (emergencyPhone && emergencyPhone.length > 20) {
    return {
      success: false,
      error: "El teléfono de emergencia supera la longitud permitida.",
    };
  }

  if (gender && gender.length > 20) {
    return {
      success: false,
      error: "El género supera la longitud permitida.",
    };
  }

  if (address && address.length > 250) {
    return {
      success: false,
      error: "El domicilio supera la longitud permitida.",
    };
  }

  if (emergencyContact && emergencyContact.length > 100) {
    return {
      success: false,
      error: "El contacto de emergencia supera la longitud permitida.",
    };
  }

  return {
    success: true,
    data: {
      first_name: firstName,
      last_name: lastName,
      phone,
      dni,
      date_of_birth: dateOfBirth,
      gender,
      address,
      emergency_contact: emergencyContact,
      emergency_phone: emergencyPhone,
    },
  };
}
