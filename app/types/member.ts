
export type MemberMembershipPeriod = {
  plan_name: string;
  payment_status: string | null;
  start_date: string | null;
  end_date: string | null;
};

export type Member = {
  id: number;
  user_id: number | null;
  trainer_id?: number | null;
  gym_id?: number | null;

  // Información personal
  first_name: string;
  last_name: string;
  dni?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  address?: string | null;

  // Datos de contacto
  email: string;
  phone?: string | null;
  emergency_contact?: string | null;
  emergency_phone?: string | null;

  // Imagen de perfil
  photo_url?: string | null;
  avatar_url?: string | null;

  // Perfil deportivo
  routine_id?: number | null;
  activity_type?: string | null;
  level?: string | null;

  // Información administrativa
  status: string;
  join_date?: string | null;
  created_at: string;
  updated_at: string;
  membership_id?: number | null;

  // Información de membresía (joins)
  plan_name?: string | null;
  subscription_status?: string | null;
  subscription_payment_status?: string | null;
  subscription_start?: string | null;
  subscription_end?: string | null;
  // Solo presentación administrativa; no reemplazan la membresía vigente.
  previous_membership?: MemberMembershipPeriod | null;
  upcoming_membership?: MemberMembershipPeriod | null;
};
