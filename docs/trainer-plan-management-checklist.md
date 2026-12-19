# Planificador: gestión de plantillas (QA)

No aplicar una migración nueva: el esquema de referencia 007 ya admite `archived`. Antes de integrar, verificar en la base **de desarrollo** que las restricciones coincidan con el esquema.

Consulta de sólo lectura:

```sql
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid IN ('public.training_plans'::regclass, 'public.member_training_plans'::regclass)
ORDER BY conrelid, conname;
```

La restricción de estado debe admitir draft, published y archived; verificar FK de asignación a plantilla, y FK de origen de copias.

## Verificación funcional en un gimnasio de prueba

- Crear borrador, cambiar nombre/descripción y ejercicios, guardar, refrescar y verificar persistencia.
- Duplicar borrador/publicada/archivada: la copia queda draft, con categorías y sin nuevas asignaciones; original intacta.
- Borrar borrador propio sin referencias y comprobar que desaparece.
- Duplicar un borrador, volver al original y comprobar que el borrado no está disponible; intentar sólo en un entorno de prueba y verificar rechazo del servidor.
- Publicar un borrador válido, asignarlo a un alumno de prueba y abrir su entrenamiento.
- Archivar la plantilla publicada, confirmar que desaparece de las vigentes y selectores de asignación individual/masiva, pero sigue accesible mediante filtro Archivadas.
- Confirmar que la asignación del alumno, título, duración, snapshot y sesiones siguen iguales; completar un ejercicio de prueba.
- Intentar asignar desde otra pestaña abierta antes de archivar: debe fallar. Restaurarla y comprobar que puede asignarse a otro alumno.
- Intentar editar, archivar, restaurar o eliminar una plantilla de otro entrenador/gimnasio: debe fallar en servidor.
- Revisar buscador, filtros, recuento de alumnos activos/programados y fecha de modificación (Argentina).
- Revisar escritorio y móvil, teclado y confirmaciones.

No ejecutar pruebas de borrado con datos reales. Compilar con `npx tsc --noEmit` y `npm run build` antes de integrar.
