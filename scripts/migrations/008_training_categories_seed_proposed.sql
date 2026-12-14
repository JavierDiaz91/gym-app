-- KIVRA - Catalogo general de categorias deportivas
-- Ejecutar despues de la migracion 007.
-- Catalogo inicial: 29 categorias.
-- No modifica categorias particulares ni planes existentes.
-- No habilita automaticamente categorias para los gimnasios.

BEGIN;

INSERT INTO training_categories (
    gym_id,
    dimension,
    slug,
    label
)
VALUES

-- DISCIPLINAS (10)
(NULL, 'discipline', 'musculacion', 'Musculación'),
(NULL, 'discipline', 'running', 'Running'),
(NULL, 'discipline', 'funcional', 'Funcional'),
(NULL, 'discipline', 'movilidad', 'Movilidad'),
(NULL, 'discipline', 'preparacion_fisica', 'Preparación física'),
(NULL, 'discipline', 'pilates', 'Pilates'),
(NULL, 'discipline', 'cross_training', 'Cross training'),
(NULL, 'discipline', 'rehabilitacion_fisica', 'Rehabilitación física'),
(NULL, 'discipline', 'readaptacion_deportiva', 'Readaptación deportiva'),
(NULL, 'discipline', 'entrenamiento_personalizado', 'Entrenamiento personalizado'),

-- OBJETIVOS (10)
(NULL, 'objective', 'fuerza', 'Fuerza'),
(NULL, 'objective', 'hipertrofia', 'Hipertrofia'),
(NULL, 'objective', 'resistencia', 'Resistencia'),
(NULL, 'objective', 'potencia', 'Potencia'),
(NULL, 'objective', 'movilidad', 'Movilidad'),
(NULL, 'objective', 'perdida_peso', 'Pérdida de peso'),
(NULL, 'objective', 'recuperacion_funcional', 'Recuperación funcional'),
(NULL, 'objective', 'prevencion_lesiones', 'Prevención de lesiones'),
(NULL, 'objective', 'mejorar_salud', 'Mejorar la salud'),
(NULL, 'objective', 'rendimiento_deportivo', 'Rendimiento deportivo'),

-- NIVELES (3)
(NULL, 'level', 'principiante', 'Principiante'),
(NULL, 'level', 'intermedio', 'Intermedio'),
(NULL, 'level', 'avanzado', 'Avanzado'),

-- PUBLICO (6)
(NULL, 'audience', 'todos', 'Todos'),
(NULL, 'audience', 'mujeres', 'Mujeres'),
(NULL, 'audience', 'hombres', 'Hombres'),
(NULL, 'audience', 'adolescentes', 'Adolescentes'),
(NULL, 'audience', 'adultos_mayores', 'Adultos mayores'),
(NULL, 'audience', 'deportistas', 'Deportistas')

ON CONFLICT (dimension, slug)
WHERE gym_id IS NULL
DO NOTHING;

COMMIT;