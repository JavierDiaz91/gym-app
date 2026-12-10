
BEGIN;

CREATE OR REPLACE FUNCTION public.kivra_save_gym_schedules(
    p_gym_id integer,
    p_schedules jsonb,
    p_holidays jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_schedule jsonb;
    v_range jsonb;
    v_holiday jsonb;

    v_schedule_id integer;
    v_day_group text;
    v_is_closed boolean;

    v_open_time time;
    v_close_time time;

    v_holiday_date date;
    v_reason text;

    v_used_groups text[] := ARRAY[]::text[];
    v_used_dates date[] := ARRAY[]::date[];

BEGIN

    -- 1. Validar y bloquear el gimnasio.
    IF p_gym_id IS NULL OR p_gym_id <= 0 THEN
        RAISE EXCEPTION 'INVALID_GYM_ID';
    END IF;

    PERFORM id
    FROM public.gyms
    WHERE id = p_gym_id
      AND status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'GYM_NOT_ACTIVE';
    END IF;

    -- 2. Validar estructura general.
    IF jsonb_typeof(p_schedules)
        IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'INVALID_SCHEDULES';
    END IF;

    IF jsonb_array_length(p_schedules) <> 3 THEN
        RAISE EXCEPTION 'INVALID_SCHEDULE_COUNT';
    END IF;

    IF jsonb_typeof(p_holidays)
        IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'INVALID_HOLIDAYS';
    END IF;

    IF jsonb_array_length(p_holidays) > 366 THEN
        RAISE EXCEPTION 'TOO_MANY_HOLIDAYS';
    END IF;

    -- 3. Validar todos los horarios.
    FOR v_schedule IN
        SELECT value
        FROM jsonb_array_elements(p_schedules)
    LOOP

        IF jsonb_typeof(v_schedule)
            IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION 'INVALID_SCHEDULE';
        END IF;

        v_day_group := v_schedule->>'dayGroup';

        IF v_day_group IS NULL
           OR v_day_group NOT IN (
               'lun_vie',
               'sabado',
               'domingo'
           ) THEN
            RAISE EXCEPTION 'INVALID_DAY_GROUP';
        END IF;

        IF v_day_group = ANY(v_used_groups) THEN
            RAISE EXCEPTION 'DUPLICATE_DAY_GROUP';
        END IF;

        v_used_groups :=
            array_append(v_used_groups, v_day_group);

        IF jsonb_typeof(v_schedule->'isClosed')
            IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'INVALID_CLOSED_STATUS';
        END IF;

        v_is_closed :=
            (v_schedule->>'isClosed')::boolean;

        IF jsonb_typeof(v_schedule->'ranges')
            IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'INVALID_RANGES';
        END IF;

        IF v_is_closed THEN

            IF jsonb_array_length(
                v_schedule->'ranges'
            ) <> 0 THEN
                RAISE EXCEPTION 'CLOSED_DAY_WITH_RANGES';
            END IF;

        ELSE

            IF jsonb_array_length(
                v_schedule->'ranges'
            ) NOT BETWEEN 1 AND 10 THEN
                RAISE EXCEPTION 'INVALID_RANGE_COUNT';
            END IF;

        END IF;

        -- Validar cada rango.
        FOR v_range IN
            SELECT value
            FROM jsonb_array_elements(
                v_schedule->'ranges'
            )
        LOOP

            IF jsonb_typeof(v_range)
                IS DISTINCT FROM 'object'
               OR jsonb_typeof(v_range->'openTime')
                IS DISTINCT FROM 'string'
               OR jsonb_typeof(v_range->'closeTime')
                IS DISTINCT FROM 'string'
               OR COALESCE(v_range->>'openTime', '')
                  !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
               OR COALESCE(v_range->>'closeTime', '')
                  !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            THEN
                RAISE EXCEPTION 'INVALID_RANGE_TIME';
            END IF;

            v_open_time :=
                (v_range->>'openTime')::time;

            v_close_time :=
                (v_range->>'closeTime')::time;

            IF v_open_time >= v_close_time THEN
                RAISE EXCEPTION 'INVALID_RANGE_ORDER';
            END IF;

        END LOOP;

        -- Detectar rangos superpuestos o duplicados.
        IF EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
                v_schedule->'ranges'
            ) WITH ORDINALITY AS a(item, pos)
            JOIN jsonb_array_elements(
                v_schedule->'ranges'
            ) WITH ORDINALITY AS b(item, pos)
                ON a.pos < b.pos
            WHERE
                (a.item->>'openTime')::time
                    < (b.item->>'closeTime')::time
                AND
                (b.item->>'openTime')::time
                    < (a.item->>'closeTime')::time
        ) THEN
            RAISE EXCEPTION 'OVERLAPPING_RANGES';
        END IF;

    END LOOP;

    -- 4. Validar feriados.
    FOR v_holiday IN
        SELECT value
        FROM jsonb_array_elements(p_holidays)
    LOOP

        IF jsonb_typeof(v_holiday)
            IS DISTINCT FROM 'object'
           OR jsonb_typeof(v_holiday->'fecha')
            IS DISTINCT FROM 'string'
           OR jsonb_typeof(v_holiday->'motivo')
            IS DISTINCT FROM 'string'
           OR COALESCE(v_holiday->>'fecha', '')
              !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        THEN
            RAISE EXCEPTION 'INVALID_HOLIDAY';
        END IF;

        v_holiday_date :=
            (v_holiday->>'fecha')::date;

        IF to_char(v_holiday_date, 'YYYY-MM-DD')
            <> v_holiday->>'fecha' THEN
            RAISE EXCEPTION 'INVALID_HOLIDAY_DATE';
        END IF;

        v_reason :=
            btrim(v_holiday->>'motivo');

        IF char_length(v_reason)
            NOT BETWEEN 1 AND 255 THEN
            RAISE EXCEPTION 'INVALID_HOLIDAY_REASON';
        END IF;

        IF v_holiday_date = ANY(v_used_dates) THEN
            RAISE EXCEPTION 'DUPLICATE_HOLIDAY';
        END IF;

        v_used_dates :=
            array_append(v_used_dates, v_holiday_date);

    END LOOP;

    -- 5. Guardar horarios y rangos.
    FOR v_schedule IN
        SELECT value
        FROM jsonb_array_elements(p_schedules)
    LOOP

        v_day_group := v_schedule->>'dayGroup';

        v_is_closed :=
            (v_schedule->>'isClosed')::boolean;

        v_open_time := NULL;
        v_close_time := NULL;

        -- Mantener compatibilidad con horarios simples.
        -- Para horarios multiples no representar
        -- incorrectamente todo el dia como abierto.
        IF NOT v_is_closed
           AND jsonb_array_length(
               v_schedule->'ranges'
           ) = 1 THEN

            v_open_time :=
                (v_schedule->'ranges'->0->>'openTime')::time;

            v_close_time :=
                (v_schedule->'ranges'->0->>'closeTime')::time;

        END IF;

        INSERT INTO public.gym_schedules (
            gym_id,
            day_group,
            open_time,
            close_time,
            is_closed,
            updated_at
        )
        VALUES (
            p_gym_id,
            v_day_group,
            v_open_time,
            v_close_time,
            v_is_closed,
            NOW()
        )
        ON CONFLICT (gym_id, day_group)
        DO UPDATE SET
            open_time = EXCLUDED.open_time,
            close_time = EXCLUDED.close_time,
            is_closed = EXCLUDED.is_closed,
            updated_at = NOW()
        RETURNING id INTO v_schedule_id;

        -- Eliminar solamente los rangos retirados.
        DELETE FROM public.gym_schedule_ranges r
        WHERE r.schedule_id = v_schedule_id
          AND NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements(
                  v_schedule->'ranges'
              ) AS x(item)
              WHERE
                  (x.item->>'openTime')::time = r.open_time
                  AND
                  (x.item->>'closeTime')::time = r.close_time
          );

        -- Insertar los rangos nuevos.
        INSERT INTO public.gym_schedule_ranges (
            schedule_id,
            open_time,
            close_time
        )
        SELECT
            v_schedule_id,
            (x.item->>'openTime')::time,
            (x.item->>'closeTime')::time
        FROM jsonb_array_elements(
            v_schedule->'ranges'
        ) AS x(item)
        ON CONFLICT (
            schedule_id,
            open_time,
            close_time
        )
        DO NOTHING;

    END LOOP;

    -- 6. Eliminar feriados retirados.
    DELETE FROM public.gym_holidays h
    WHERE h.gym_id = p_gym_id
      AND NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
              p_holidays
          ) AS x(item)
          WHERE
              (x.item->>'fecha')::date = h.holiday_date
      );

    -- 7. Insertar o actualizar feriados.
    INSERT INTO public.gym_holidays (
        gym_id,
        holiday_date,
        description
    )
    SELECT
        p_gym_id,
        (x.item->>'fecha')::date,
        btrim(x.item->>'motivo')
    FROM jsonb_array_elements(
        p_holidays
    ) AS x(item)
    ON CONFLICT (gym_id, holiday_date)
    DO UPDATE SET
        description = EXCLUDED.description;

END;
$function$;

-- 8. Restringir permisos de ejecucion.
REVOKE ALL ON FUNCTION
    public.kivra_save_gym_schedules(
        integer, jsonb, jsonb
    )
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
    public.kivra_save_gym_schedules(
        integer, jsonb, jsonb
    )
TO neondb_owner;

COMMIT;
