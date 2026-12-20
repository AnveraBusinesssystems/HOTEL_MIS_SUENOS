import {readHmsTable} from '../server/hms-data.mjs'
import {makeReservations} from '../server/reservations-data.mjs'
import {reservationAction} from '../server/cash-operations.mjs'
import {operationalHandler} from '../server/operational-http.mjs'
export const config={maxDuration:60}
export default operationalHandler({read:async req=>makeReservations(await readHmsTable(req,'RESERVAS')),write:reservationAction,actions:['reservations.payment','reservations.refund','reservations.update']})
