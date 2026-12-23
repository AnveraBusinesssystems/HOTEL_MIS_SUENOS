// Same-origin Vercel transport. Credentials stay in the HttpOnly session cookie.
// Only explicitly migrated actions are enabled; remaining service contracts
// fail closed until their domain handlers are implemented and verified.
type ApiPath = '/api/summary' | '/api/indicators' | '/api/rms' | '/api/reservations' |
  '/api/operation' | '/api/cash' | '/api/cashflow' | '/api/cashflow-forecast' | '/api/reservation-sync' | '/api/session'
type ApiEnvelope<T> = { ok: boolean; data?: T; error?: string | { code?: string; message?: string } }
type Query = Record<string, string | boolean | number>
type Options = { method?: 'GET' | 'POST' | 'DELETE'; query?: Query; body?: Record<string, unknown>; signal?: AbortSignal; timeoutMs?: number }

export type SitePrincipal = { id: string; name: string; role: 'Dueño' | 'Gerencia' }

async function request<T>(path: ApiPath, options: Options = {}): Promise<ApiEnvelope<T>> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(options.query ?? {})) query.set(key, String(value))
  const search = query.toString()
  const url = path + (search ? '?' + search : '')
  const method = options.method ?? 'GET'
  const response = await fetch(url, {
    method, credentials: 'same-origin', cache: 'no-store',
    signal: options.signal ?? AbortSignal.timeout(options.timeoutMs ?? 35000),
    ...(options.body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.body) } : {}),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('El servidor no devolvió datos válidos.')
  const envelope = await response.json() as ApiEnvelope<T>
  if (!response.ok || !envelope.ok) {
    const message = typeof envelope.error === 'string' ? envelope.error : envelope.error?.message
    throw Error(message || (response.status === 401 ? 'Sesión no válida.' : 'No se pudo completar la solicitud.'))
  }
  return envelope
}
async function data<T>(path: ApiPath, options?: Options): Promise<T> {
  const result = await request<T>(path, options)
  if (result.data === undefined) throw Error('Respuesta del servidor incompleta.')
  return result.data
}
const get = <T,>(path: ApiPath, query?: Query, signal?: AbortSignal) => data<T>(path, { query, signal })

export const apiClient = {
  isConfigured: true,
  // These flags are for operational modules, not for the login itself.
  // Keep each module disabled until its server business actions are migrated.
  canReadPrivate: false,
  canWrite: false,
  get,
  async post<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
    const paths: Record<string, ApiPath> = {
      'reservations.payment': '/api/reservations', 'reservations.refund': '/api/reservations', 'reservations.update': '/api/reservations',
      'operation.event': '/api/operation',
      'cash.movement.create': '/api/cash', 'cash.movement.annul': '/api/cash',
      'cash.day.save': '/api/cash', 'cash.day.close': '/api/cash',
      'cashflow.forecast.create': '/api/cashflow-forecast', 'cashflow.forecast.update': '/api/cashflow-forecast',
      'cashflow.forecast.remove': '/api/cashflow-forecast',
    }
    if (Object.prototype.hasOwnProperty.call(paths, action)) return data<T>(paths[action], { method: 'POST', body: { ...payload, action }, timeoutMs: 65000 })
    throw Error('Acción pendiente de migración a Vercel: ' + action)
  },
  async session(): Promise<SitePrincipal> {
    const principal = await get<SitePrincipal>('/api/session')
    if ((principal?.role !== 'Dueño' && principal?.role !== 'Gerencia') || typeof principal.id !== 'string' || typeof principal.name !== 'string')
      throw Error('Identidad del servidor inválida.')
    return principal
  },
  async login(password: string): Promise<SitePrincipal> {
    await request('/api/session', { method: 'POST', body: { password } })
    return this.session()
  },
  async logout(): Promise<void> {
    await request('/api/session', { method: 'DELETE' })
  },
  syncReservations: () => data<{ lastSync: string; stats: { conflicts: number } }>('/api/reservation-sync', {
    method: 'POST', body: { action: 'sync' }, timeoutMs: 310000,
  }),
}
