import {operationalHandler} from '../server/operational-http.mjs'
import {readOperation,operationAction} from '../server/operation-data.mjs'
export const config={maxDuration:60}
export default operationalHandler({read:readOperation,write:operationAction,actions:['operation.event'],authorize:principal=>['Dueño','Gerencia'].includes(principal.role)})
