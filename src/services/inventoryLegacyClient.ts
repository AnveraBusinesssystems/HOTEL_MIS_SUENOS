// Inventory is outside Phase 1. Keep its legacy configuration isolated and
// fail closed exactly as before until the Inventory API is migrated.
const appsScriptUrl = (import.meta.env.VITE_APPS_SCRIPT_URL ?? '').trim()
export const inventoryLegacyClient = {
  isConfigured: Boolean(appsScriptUrl),
  canReadPrivate: false,
  canWrite: false,
  async post<T>(_action: string, _payload: Record<string, unknown> = {}): Promise<T> {
    throw Error('Inventario pendiente de migración a Vercel.')
  },
}
