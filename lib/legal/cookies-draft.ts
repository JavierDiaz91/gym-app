import type { LegalDocument } from "@/components/legal/legal-draft"

export const document: LegalDocument = {
  "title": "Cookies y almacenamiento",
  "introduction": "Inventario preliminar de tecnologías utilizadas por Kivra, basado en el código disponible.",
  "sections": [
    {
      "title": "Qué son y para qué sirven",
      "paragraphs": [
        "Las cookies y el almacenamiento local permiten mantener sesiones, recordar configuraciones y guardar determinados estados de la interfaz. No todas estas tecnologías se utilizan para publicidad."
      ]
    },
    {
      "title": "Cookie de sesión",
      "paragraphs": [
        "session: mantiene la autenticación del usuario. El código establece una duración máxima de siete días, HttpOnly, SameSite=Lax y Secure en producción. Se elimina al cerrar sesión; el servidor puede invalidar el acceso."
      ]
    },
    {
      "title": "Vinculación con Mercado Pago",
      "paragraphs": [
        "__Host-kivra_mp_oauth: protege el flujo de autorización al vincular una cuenta. Duración máxima configurada: diez minutos. Se utiliza cuando se inicia ese flujo de integración."
      ]
    },
    {
      "title": "Preferencias y progreso",
      "paragraphs": [
        "sidebar_state: conserva el estado del menú lateral durante siete días donde el componente se utiliza. next-themes permite recordar el tema de interfaz; se debe verificar la clave y su duración real en producción. El código de rutinas también usa almacenamiento local para registros parciales de ejercicios; estos datos pueden persistir hasta eliminación por el navegador o la aplicación. Se debe comprobar su limpieza y separación entre usuarios."
      ]
    },
    {
      "title": "Estadísticas de navegación",
      "paragraphs": [
        "Vercel Web Analytics está integrado y, según la documentación del proveedor, no depende de cookies de seguimiento. Su uso se debe informar y verificar en producción. Se propone limitar los eventos a páginas públicas y eliminar parámetros de consulta y fragmentos para reducir exposición de datos."
      ]
    },
    {
      "title": "Cookies opcionales y gestión",
      "paragraphs": [
        "La revisión parcial no identificó scripts de seguimiento publicitario activos. No obstante, debe inspeccionarse la web desplegada y sus servicios de terceros antes de afirmar un inventario completo. Si se incorporan tecnologías opcionales que requieran consentimiento, deberán permanecer deshabilitadas hasta contar con la elección válida del usuario.",
        "Podés administrar o eliminar el almacenamiento desde el navegador. Bloquear cookies necesarias puede impedir iniciar sesión o conectar Mercado Pago. Esta página no es un selector de preferencias ni pretende simular consentimiento."
      ]
    },
    {
      "title": "Servicios externos y revisión",
      "paragraphs": [
        "Los servicios externos, entre ellos Mercado Pago al continuar a su checkout, mantienen sus propios avisos y tecnologías. Esta política deberá reflejar las tecnologías efectivamente utilizadas y actualizarse cuando cambien."
      ]
    }
  ]
}
