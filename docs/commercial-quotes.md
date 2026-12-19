# Cotizaciones comerciales de Kivra

Ruta: /admin/cotizaciones (solo superadmin). El PDF se descarga mediante una ruta autenticada independiente. No crea gimnasios, facturas, pagos ni suscripciones.

## Instalación
1. Aplicar database/migrations/20261218_kivra_commercial_quotes.sql primero en la base de desarrollo/preview. No requiere nuevas variables de entorno ni dependencias.
2. Deploy de la rama y verificar con superadmin. Verificar también que admin y otros roles no accedan a la página, acciones ni PDF.
3. Aplicar la migración en producción únicamente después de aprobar la prueba y antes de desplegar la funcionalidad.

## Uso
- Seleccionar un plan activo del catálogo (se copian nombre y cupos) o una propuesta personalizada. Los módulos esenciales se incluyen siempre. Los precios de catálogo existentes permanecen en pesos; **ingresar valores comerciales USD explícitamente**.
- Consultar BNA. Se lee la tabla de billetes de la página oficial y se distingue de divisas. El servidor verifica nuevamente la tasa antes de guardar; ante cambios o indisponibilidad, exige revisar la propuesta. El fallback manual registra la fecha publicada y se identifica en el PDF.
- Guardar registra una instantánea independiente (precios, módulos, cupos, descuento, tasa, fuente y fechas). La serie usa el ID de la tabla; se permiten saltos. Descargar PDF A4 con texto seleccionable.
- Registrar envío y aceptación o rechazo; la vigencia se calcula por fecha argentina. Duplicar para corregir o renovar una propuesta; no cambia la anterior. El historial muestra las últimas 200.
- El equivalente ARS es informativo. No hay modificación del motor de facturación ni conversión de cotización a contrato. Las condiciones son borrador comercial, con revisión legal pendiente.

## Pruebas
Ejecutar: node --import tsx --test tests/commercial-quotes.test.ts
Luego npx tsc --noEmit y npm run build en el repositorio completo.
Verificar consulta BNA desde Preview real, generación PDF, estados, duplicación, permisos, tipos de cambio manuales y ausencia de cambios en facturación.
