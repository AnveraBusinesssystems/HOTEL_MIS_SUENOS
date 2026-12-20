import {readCash,cashAction} from '../server/cash-operations.mjs'
import {operationalHandler} from '../server/operational-http.mjs'
export const config={maxDuration:60}
export default operationalHandler({read:readCash,write:cashAction,actions:['cash.movement.create','cash.movement.annul','cash.day.save','cash.day.close']})
