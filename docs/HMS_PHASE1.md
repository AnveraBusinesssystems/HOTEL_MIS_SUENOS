# HMS_IW — Fase 1 de migración a Vercel
## Alcance
La interfaz no cambia; tampoco el contenido de HMS_IW, Inventory o el libro auxiliar RMS. Se consolida el transporte y se prepara la escritura transaccional. Las acciones operativas no migradas siguen deshabilitadas.

## Arquitectura
- `server/google-sheets.mjs`: cliente OIDC común; credenciales temporales y scope de solo lectura por defecto. Escrituras exclusivamente en HMS_IW con sesión de dueño y origen verificado.
- `server/hms-schema.mjs`: encabezados reales, rangos y columnas escribibles por tabla. CONFIGURACION se consulta mediante rangos explícitos. Las fórmulas de RESERVAS AA:AI, ESTADO_HABITACIONES B:F, TOURS J:R, CIERRES_CAJA D:F/H:O, TURNOS_PERSONAL B/E/F/K y SOLICITUDES_PERSONAL D quedan fuera del escritor operativo.
- `server/hms-data.mjs`: lectura validada y transacción de escritura. Un nombre de rango exclusivo en HMS_SYNC_STATE coordina a los escritores de Vercel; el ID es único para cada ejecución. La escritura de valores y la liberación del bloqueo se incluyen en el mismo batch. Si una ejecución es terminada abruptamente podría quedar un bloqueo pendiente, que requiere revisión administrativa; no se elimina automáticamente un bloqueo ajeno.
- `api/reservation-sync.js`: usa el mismo escritor; conserva el plan de conciliación Cloudbeds y el alcance A:Z, sin tocar fórmulas de normalización. No se permite alterar datos de otro libro con este escritor.
- `src/services/apiClient.ts`: transporte de mismo origen y sesión con cookie HttpOnly. No hay JSONP ni endpoint genérico de edición. Los endpoints de negocio futuros deberán validar cantidades, estados, catálogos, restricciones y permisos antes de generar patches. El navegador no envía rangos ni instrucciones de escritura.
- `src/services/inventoryLegacyClient.ts`: mantiene aislada y bloqueada la configuración anterior de Inventory.
- `api/session.js`: devuelve la identidad de dueño verificada, no la identidad almacenada en el navegador. Conserva la contraseña privada actual; no implementa todavía cuentas individuales ni limitación de intentos de login.

## Reglas para las fases siguientes
1. Añadir una API de dominio por módulo y tests de autorización, validación, idempotencia y errores.
2. Usar HMS_TABLES para validar las columnas y la misma transacción para todos los cambios de un movimiento (por ejemplo, RESERVAS V/W y MOVIMIENTOS_CAJA juntos).
3. Las categorías, departamentos, roles y estados deben corresponder a CONFIGURACION y a la validación real de la hoja; los identificadores vienen del servidor, no del rol declarado por el navegador.
4. No usar la transacción genérica directamente desde HTTP ni habilitar servicios pendientes mediante un flag global sin haber implementado los endpoints.
5. Probar con datos autorizados antes de activar cada módulo. Las ediciones manuales en Sheets no participan del mutex; revalidar el estado antes de confirmar movimientos.
6. Inventory se migra posteriormente. No combinar RMS ni retirar aún los archivos de Apps Script que sirven como referencia.
