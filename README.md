# Hotel Mis Sueños Holbox — HMS
Panel interno de operación y revenue management. React + TypeScript + Vite, API serverless de Vercel.

## Estado actual — migración Fase 1
- Vercel es el backend de HMS_IW. La identidad de la cuenta principal se valida en el servidor mediante la sesión existente.
- Resumen, Indicadores, Reservas (consulta), Cashflow, RMS y sincronización Cloudbeds utilizan la API de Vercel.
- Caja, Operación, Tours, Personal y las escrituras operativas de Reservas permanecen bloqueadas hasta implementar sus funciones de negocio en las siguientes fases.
- Inventory conserva su contrato legado aislado y deshabilitado. RMS sigue leyendo su libro auxiliar hasta la futura consolidación en HMS_IW.
- Los archivos en `google-apps-script/` son referencia de la implementación anterior y no deben utilizarse como vía alternativa para activar escrituras. Se retirarán después de migrar cada módulo e Inventory.

## Desarrollo y pruebas
```sh
npm install
npm test
npm run build
```

La configuración de GCP, Cloudbeds y los accesos se mantienen en variables privadas de Vercel. No poner secretos en variables VITE_*. La clave de la cuenta principal es `HMS_SITE_PASSWORD`, la de Gerencia (sin Cashflow ni Pronóstico) es `HMS_MANAGER_PASSWORD` y `HMS_SESSION_SECRET` firma las sesiones (mínimo 32 caracteres aleatorios).

Consulta [Fase 1 — infraestructura HMS_IW](docs/HMS_PHASE1.md) para conocer las reglas del backend y las siguientes etapas. Los documentos de auditoría de noviembre de 2026 se conservan como historial, no como estado actual del despliegue.
