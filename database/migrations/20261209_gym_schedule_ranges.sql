BEGIN;

CREATE TABLE public.gym_schedule_ranges (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    schedule_id integer NOT NULL,

    open_time time without time zone NOT NULL,

    close_time time without time zone NOT NULL,

    created_at timestamptz NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_gym_schedule_ranges_schedule
        FOREIGN KEY (schedule_id)
        REFERENCES public.gym_schedules(id)
        ON DELETE CASCADE,

    CONSTRAINT chk_gym_schedule_ranges_valid_time
        CHECK (open_time < close_time),

    CONSTRAINT uq_gym_schedule_ranges
        UNIQUE (schedule_id, open_time, close_time)
);

-- Migrar los horarios existentes.
INSERT INTO public.gym_schedule_ranges (
    schedule_id,
    open_time,
    close_time
)
SELECT
    id,
    open_time,
    close_time
FROM public.gym_schedules
WHERE is_closed IS FALSE
  AND open_time IS NOT NULL
  AND close_time IS NOT NULL
  AND open_time < close_time;

COMMIT;