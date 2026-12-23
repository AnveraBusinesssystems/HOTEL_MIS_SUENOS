import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const client = file('src/services/apiClient.ts')
const app = file('src/App.tsx')
const service = file('src/services/staffService.ts')
const backend = file('google-apps-script/Code.gs')
const personal = file('google-apps-script/Staff.gs')
const workflow = file('.github/workflows/deploy.yml')
const integration = file('src/services/staffIntegration.ts')

test('Vercel transport uses same-origin sessions and pending business actions fail closed', () => {
  assert.match(client, /credentials: 'same-origin'/)
  assert.match(client, /canReadPrivate: false/)
  assert.match(client, /canWrite: false/)
  assert.match(client, /Acción pendiente de migración a Vercel/)
  assert.doesNotMatch(client, /VITE_APPS_SCRIPT_URL|createElement\('script'\)/)
  assert.match(file('src/services/inventoryLegacyClient.ts'), /canWrite: false/)
  assert.match(app, /apiClient\.session\(\)/)
  assert.match(app, /apiClient\.login\(password\)/)
  assert.match(backend, /if \(\['summary.get','indicators.get','rms.get'\]\.indexOf\(request\.action\) < 0\)/)
  assert.match(app, /const staffMode: StaffPersistence\['mode'\] = 'preview'/)
  assert.match(app, /system-demo-banner/)
  assert.match(app, /DATOS AGREGADOS EN VIVO/)
})

test('all staffService actions match Google Apps Script router actions', () => {
  const actions = [...service.matchAll(/'(?<action>staff\.[a-z.]+)'/g)].map(match => match.groups.action)
  assert.equal(actions.length, 8, 'Expected all eight Personal API methods')
  for (const action of actions) {
    assert.ok(backend.includes("case '" + action + "':"), 'Missing Apps Script route ' + action)
  }
})

test('server-side Personal route requires authenticated identity for every write', () => {
  for (const functionName of [
    'saveStaffEmployee_', 'setStaffStatus_', 'saveStaffSchedules_', 'deleteStaffSchedule_',
    'createStaffRequest_', 'reviewStaffRequest_', 'punchStaff_', 'getStaff_',
  ]) {
    assert.ok(personal.includes('function ' + functionName + '('), 'Missing ' + functionName)
  }
  assert.match(personal, /AUTH_NOT_CONFIGURED/)
  assert.match(personal, /staffAuth_\(req/)
  assert.match(personal, /LockService\.getScriptLock/)
  assert.match(integration, /mode: 'preview' \| 'live'/)
})

test('deployment blocks on synthetic tests and TypeScript build', () => {
  const testStep = workflow.indexOf('npm test')
  const buildStep = workflow.indexOf('npm run build')
  assert.ok(testStep > 0 && buildStep > testStep)
  assert.match(file('package.json'), /test:staff/)
})

test('production launch docs and demo warning exist', () => {
  assert.match(app, /DATOS AGREGADOS EN VIVO/)
  assert.match(file('src/staff-management.css'), /\.system-demo-banner/)
})

test('login keeps PIN masked, requests numeric keyboard and filters non-digits', () => {
  assert.match(app, /id="password"[^>]*type="password"[^>]*inputMode="numeric"[^>]*pattern="\[0-9\]\+"/)
  assert.ok(app.includes("event.target.value.replace(/[^0-9]/g, '')"))
})
