# Kivra — revisión legal antes de publicación (18/12/2026)

Los documentos son borradores de trabajo versión 0.2, no vigentes. Las nuevas rutas se limitan a Vercel Preview y desarrollo; /privacidad mantiene el aviso comercial anterior en producción. No activar aceptaciones hasta completar y aprobar los textos.

## Información y decisiones pendientes
- Titular persona física, CUIT y calle/altura/piso declarados por el responsable. Configurar los valores por entorno en Vercel, sin guardar datos fiscales ni domicilio en Git. Localidad y provincia informadas por el titular; cargar junto con los otros valores en Vercel. Modalidad inicial definida: propuesta comercial individual y acuerdo previo con cada cliente. Pendiente configurar los valores reales, confirmar canales de atención y aprobar documentación.
- Definir planes, renovaciones, actualización de precios, facturación, cancelación, períodos de gracia y soporte. Evaluar normativa de consumo y mecanismos de baja/arrepentimiento según el modelo de contratación.
- Validar categorías de datos, tratamiento de menores y datos sensibles; inventariar proveedores (Neon, Vercel, Blob, correo, Mercado Pago), contratos y localización. Evaluar inscripción de bases y garantías de transferencias internacionales; no asumir cumplimiento.
- Definir períodos de retención reales, política de backups, exportación, supresión y gestión de incidentes; establecer responsable y proceso para solicitudes de derechos.
- Revisar el inventario de cookies, almacenamiento y solicitudes de red en producción (sitio anónimo, login, paneles, OAuth, pagos). Verificar que no se envíen datos identificatorios a Analytics, incluidas referencias externas; el filtro propuesto permite únicamente pageview de rutas públicas y elimina query/hash de la URL. Revisar eventos en herramientas de red. Evaluar consentimiento separado para tecnologías opcionales y publicidad.
- Verificar el aislamiento y limpieza del progreso local de rutinas al cambiar de cuenta.
- Tras revisión profesional de los documentos, publicar versión definitiva, fecha vigente y enlaces reales en puntos de recogida de datos/usuarios. Implementar registro de aceptación versionado cuando aplique (usuario/cliente, documento, versión, timestamp, tipo de aceptación y evidencia mínima), sin insertar registros retroactivos ficticios ni condicionar acceso a consentimientos opcionales.
- Validar el flujo de contratación, derechos, baja y exportación mediante pruebas de extremo a extremo.
- Validar compilación y accesibilidad móvil, navegación entre páginas y protección de las rutas de borrador en producción.

## Variables legales y despliegue
- KIVRA_LEGAL_OWNER
- KIVRA_LEGAL_TAX_ID
- KIVRA_LEGAL_ADDRESS
- KIVRA_LEGAL_LOCALITY
- KIVRA_LEGAL_PROVINCE
- KIVRA_LEGAL_CONTACT_EMAIL

Usar variables del servidor (sin prefijo NEXT_PUBLIC_), inicialmente limitadas al entorno Preview de la rama legal. Los valores se muestran en documentos de esa versión, por lo que hay que restringir el acceso al preview antes de configurarlos si no están aprobados para divulgación pública. Los datos no deben guardarse en archivos .env versionados. Redeploy tras cambios de variables. Antes de activar las rutas en producción, comprobar que todos los campos están completos y aprobados.

## Referencias oficiales de trabajo
- Ley 25.326: https://www.argentina.gob.ar/normativa/nacional/64790/actualizacion
- AAIP, transferencias internacionales: https://www.argentina.gob.ar/transferencias-internacionales
- AAIP, derechos: https://www.argentina.gob.ar/aaip/datospersonales/derechos
- Vercel Analytics: https://vercel.com/docs/analytics/privacy-policy
- Vercel, redacción de datos: https://vercel.com/docs/analytics/redacting-sensitive-data
