import {operationalHandler} from '../server/operational-http.mjs'
import {readForecast,forecastAction} from '../server/cashflow-forecast.mjs'

export const config={maxDuration:60}
export default operationalHandler({
 read:readForecast,
 write:forecastAction,
 actions:['cashflow.forecast.create','cashflow.forecast.update','cashflow.forecast.remove']
})
