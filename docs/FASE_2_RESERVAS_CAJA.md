# Fase 2 — Reservas y Caja (HMS_IW)
Vercel: GET/POST /api/reservations, GET/POST /api/cash. Solo sesión de dueño, origen mismo sitio, acciones permitidas explícitamente. No depende de Apps Script ni de Inventory.
- Reserva: M asignación individual (catálogo activo y sin conflictos), Q check-in/out, V/W pago/saldo, Z actualización. AA:AI se conservan por fórmula. No se llama a Cloudbeds para escribir: su sincronización puede sustituir Q/M; mantiene importes conciliados y reporta conflictos financieros.
- Pago: actualiza V/W y registra MOVIMIENTOS_CAJA en el mismo batch con mutex compartido con Cloudbeds, idempotencia por ID y saldo conocido y conciliado. No contabiliza cobros históricos como nuevos. El día operativo es America/Cancun.
- Caja: categorías, departamentos y métodos activos de CONFIGURACION; categoría original de la interfaz en nota JSON; los movimientos anulados permanecen en la hoja. Anulaciones de pagos ligados, reembolsos, Inventory y Tours requieren flujo especializado y no se habilitan.
- Cierres: fondo, conteo y cierre por fecha, aceptación explícita de faltantes/sobrantes, protección de días cerrados, fórmulas D:F/H:O intactas. Las fórmulas del libro cubren hasta fila 1000; el backend no permite excederla.
- Se compara la lectura antes del batch para detectar ediciones manuales; no existe CAS para celdas de Sheets y editar directamente mientras se opera puede causar conflictos. Evitar ediciones simultáneas del libro.
- No se ejecutan cobros reales de prueba; pruebas sintéticas en tests/cash-operations.test.mjs.
