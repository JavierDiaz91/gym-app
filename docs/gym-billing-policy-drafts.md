# Políticas de cobranza por gimnasio — fase 1 (DEV)

Esta primera fase permite guardar y simular políticas de facturación, aisladas por gimnasio. No ejecuta cobros ni modifica suscripciones. La política guardada es un **borrador**, no una regla activa. La modalidad vigente sigue siendo mensual desde el alta y sin recargo.

## Preparación en DEV

1. Verificar que el entorno y la conexión de Neon son exclusivamente DEV.
2. Aplicar una sola vez `database/migrations/20261229_gym_billing_policy_drafts.sql`. Crea una tabla nueva, sin backfill; no modifica tablas, funciones, triggers ni jobs de pagos existentes.
3. Agregar `ENABLE_GYM_BILLING_POLICY_DRAFTS=true` en la aplicación Next.js de DEV y volver a desplegar. No configurarlo en producción. Si está ausente o es distinto de `true`, el tab queda oculto y su API responde 404.
4. Abrir Configuración > Cobranza con una cuenta administradora que tenga habilitados los módulos settings, memberships y payments.
5. Guardar el borrador. Verificar que una recarga recupera sus valores y que otro gimnasio conserva su propia revisión. No se admite enviar un identificador de gimnasio para elegir el destino; la sesión autenticada determina el tenant.
6. Ejecutar `node --test tests/gym-billing-policy.test.mjs` con Node 24 (también puede usarse tsx). Ejecutar `npm ci` y `npm run build` con los requisitos del repositorio y variables exclusivamente de DEV.
7. Probar ausencia de autorización, solicitud de otro origen, dos sesiones que intentan guardar simultáneamente la misma revisión (la segunda recibe 409), error de BD y guardado/recarga.

## Simulación

- Alta mensual: fecha inicial hasta aniversario mensual exclusivo; si el mes de destino es más corto se limita al último día. Vencimiento de pago: fecha de alta.
- Calendario: alta hasta el primer día del mes siguiente (exclusivo), cuota completa o proporcional. El día límite de pago se limita al último día del mes y nunca es anterior al alta.
- Primera cuota proporcional: días que restan, incluyendo el de alta, divididos por días reales del mes. Cálculo en centavos y redondeo una sola vez.
- Recargo: ninguno, fijo, por día o porcentaje único. Tolerancia excluida del cómputo, tope obligatorio, sin capitalización de intereses; no se cobran recargos desde un día anterior al alta.
- Ejemplo: $30.000, alta 01/01/2027, límite 20, $2.000 por día, tope $10.000, pago 23/01: $36.000.
- El simulador no resuelve deudas de períodos cerrados ni renovación futura, aunque informa si la fecha de pago es posterior al período. No permite efectuar pagos.

## Resguardo de reglas históricas

La clave (gym_id, revision) identifica cada borrador y conserva la configuración, autor y fecha. El API inserta una revisión nueva, comprueba permisos y sesión vigentes y rechaza versiones obsoletas. No modifica borradores anteriores. No existe un camino desde esta tabla hacia cobros o suscripciones reales.

## Fase 2 (bloqueada hasta pruebas en Neon DEV)

Antes de activar reglas de cobranza, decidir y validar:
- Fecha efectiva y política de transición explícita: las membresías y pagos ya existentes siguen con su contrato actual. No recalcular deuda histórica ni reinterpretar pagos pendientes; aplicar solo a nuevas obligaciones y renovaciones elegibles después de la activación.
- Separar período de servicio, fecha límite de pago y gracia. Definir acceso ante mora, deuda de períodos vencidos y renovación anticipada.
- Congelar por obligación la revisión de política, importes en centavos, período y vencimiento; el recargo se calcula sobre esa obligación, no sobre el precio actualizado del plan.
- Crear una cotización transaccional única compartida por efectivo, transferencia y Mercado Pago. Congelar total, desglose, vigencia e identidad; la confirmación o reconciliación valida la orden emitida, incluso tras cambios de reglas o vencimientos.
- Revisar las funciones efectivamente instaladas en Neon DEV (renew_gym_membership, create_gym_member_admin, record_gym_membership_payment, prepare_gym_membership_checkout, settle_gym_mercadopago_order), porque históricamente se versionaron por distintas migraciones.
- Mantener idempotencia, bloqueo de concurrencia, aislamiento de tenants, registro del desglose, comprobantes, notificaciones y bonificaciones autorizadas y auditadas.
- Probar el flujo legacy, nuevo calendario, recargos, fechas de Argentina, cambios de precio o política, doble cobro, webhook repetido, conciliación tardía y rollback. Verificar las condiciones comerciales aplicables antes de habilitar recargos.

No activar la fase 2 con un flag de interfaz ni tocar `main` sin una revisión específica.
