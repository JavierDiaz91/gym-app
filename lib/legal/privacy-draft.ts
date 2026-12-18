import type { LegalDocument } from "@/components/legal/legal-draft"

export const document: LegalDocument = {
  "title": "Política de privacidad",
  "introduction": "Información sobre el tratamiento de datos en el sitio comercial y la plataforma Kivra.",
  "sections": [
    {
      "title": "Responsable y alcance",
      "paragraphs": [
        "Kivra es la denominación comercial del servicio prestado por el titular identificado en esta página. En los tratamientos propios de la actividad comercial y administrativa, el titular actúa como responsable; cuando procesa datos de alumnos siguiendo instrucciones de un gimnasio, actúa como prestador de servicios de tratamiento, según las finalidades y el acuerdo aplicable."
      ]
    },
    {
      "title": "Datos tratados",
      "paragraphs": [
        "Consultas comerciales: nombre, actividad, nombre comercial o profesional, correo, teléfono, localidad y mensaje. Los campos señalados como obligatorios permiten gestionar la solicitud; sin ellos no puede tramitarse por el formulario. No envíes información médica ni otros datos sensibles en una consulta.",
        "En la plataforma, según el perfil y los módulos habilitados: datos identificatorios y de contacto, datos de cuenta, fotografía de perfil, fecha de nacimiento, domicilio, género, contacto de emergencia, membresías, asistencia, reservas, rutinas y registros de entrenamiento. También pueden tratarse referencias de pagos, estados de cobro, registros operativos y de seguridad. No se deben recopilar categorías innecesarias.",
        "La prevención de abuso del formulario utiliza un identificador derivado de la dirección IP mediante HMAC, cuando está disponible. La navegación puede generar estadísticas técnicas mediante Vercel Web Analytics."
      ]
    },
    {
      "title": "Finalidades y fundamento",
      "paragraphs": [
        "Gestionar consultas y demostraciones, preparar propuestas comerciales y administrar los acuerdos previos y la facturación de Kivra, prestar funciones habilitadas por el gimnasio, autenticar usuarios, registrar operaciones y prevenir abusos. La habilitación de cada tratamiento se evaluará según el consentimiento informado cuando proceda, la necesidad contractual y las obligaciones de ley. El envío de una consulta no autoriza comunicaciones promocionales ajenas a ella."
      ]
    },
    {
      "title": "Destinatarios y proveedores",
      "paragraphs": [
        "Según la finalidad, podrán intervenir administradores y entrenadores autorizados del gimnasio, proveedores de alojamiento (Vercel), base de datos (Neon), almacenamiento, correo electrónico y Mercado Pago para los pagos integrados. Los proveedores de cada entorno, sus contratos y sus funciones deben validarse antes de la versión definitiva. En Checkout Pro el alumno completa el pago en el entorno del procesador."
      ]
    },
    {
      "title": "Alojamiento y transferencias internacionales",
      "paragraphs": [
        "El proyecto ha utilizado infraestructura de Neon en Estados Unidos y servicios de nube. Debe verificarse el mapa real de datos y regiones, incluidos proveedores de correo y almacenamiento, y establecer garantías adecuadas para las transferencias internacionales de datos de acuerdo con la Ley 25.326 y normas de la AAIP. Este documento no acredita que esas garantías estén instrumentadas."
      ]
    },
    {
      "title": "Conservación y seguridad",
      "paragraphs": [
        "La conservación se limita a la finalidad necesaria, las obligaciones legales y los períodos que correspondan al servicio contratado. Antes de publicar se deben fijar períodos para consultas, registros, datos operativos, respaldos y cuentas finalizadas, así como procedimientos de exportación y supresión. Se emplean controles de acceso por rol y medidas de seguridad; no se garantiza ausencia absoluta de incidentes."
      ]
    },
    {
      "title": "Datos de salud y menores",
      "paragraphs": [
        "Los datos relativos a la salud tienen protección especial. No deberán habilitarse campos de salud, diagnósticos, certificados médicos o información de lesiones sin evaluación jurídica específica. El tratamiento de datos de menores, sus representantes y los contactos de emergencia requiere revisar las bases y autorizaciones correspondientes. La configuración del gimnasio no reemplaza estas obligaciones."
      ]
    },
    {
      "title": "Derechos de las personas",
      "paragraphs": [
        "Podés solicitar acceso, rectificación, actualización y supresión cuando corresponda, acreditando identidad por medios proporcionados. Conforme a la Ley 25.326, el acceso debe atenderse en el plazo legal de diez días corridos, y la rectificación, actualización o supresión en cinco días hábiles cuando proceda. Para datos tratados por el gimnasio, podrá corresponder que este gestione el pedido, con asistencia de Kivra.",
        "Es posible reclamar ante la Agencia de Acceso a la Información Pública (AAIP). El procedimiento interno y sus responsables deberán quedar definidos antes de la publicación."
      ]
    },
    {
      "title": "Cookies y actualizaciones",
      "paragraphs": [
        "La política de cookies y almacenamiento identifica las tecnologías observadas en el sistema. Los cambios sustanciales de finalidad o condiciones requerirán actualización y, cuando corresponda, nueva información o autorización. Esta versión es un borrador no vigente."
      ]
    }
  ]
}
