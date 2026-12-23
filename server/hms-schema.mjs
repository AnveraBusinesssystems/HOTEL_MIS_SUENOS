// HMS_IW schema read from the live workbook. Formula columns are deliberately
// excluded from the operational write allowlist; sync has its own A:Z scope.
export const HMS_TABLES = Object.freeze({
  "RESERVAS": {
    "headerRow": 1,
    "headers": [
      "",
      "Sistema de origen",
      "ID de reserva",
      "Referencia externa",
      "Nombre del huésped",
      "Fecha de reserva",
      "Entrada",
      "Salida",
      "Noches de estancia",
      "Habitaciones reservadas",
      "Noches-habitación",
      "Tipos de habitación",
      "Habitaciones asignadas",
      "Adultos",
      "Niños",
      "Canal",
      "Estado",
      "Ingreso de habitación",
      "Impuestos",
      "Cargos / Extras",
      "Total de reserva",
      "Monto pagado",
      "Saldo",
      "Tarifa promedio por habitación",
      "Días de anticipación",
      "Última actualización",
      "Estado normalizado",
      "Canal normalizado",
      "Tipos normalizados",
      "Códigos de categoría",
      "Habitaciones normalizadas",
      "Habitación principal",
      "Habitaciones asignadas",
      "Reserva multihabitación",
      "Revisión requerida"
    ],
    "writable": [
      "M",
      "Q",
      "V",
      "W",
      "Z"
    ]
  },
  "INDICADORES": {
    "headerRow": 6,
    "headers": [
      "Mes",
      "Noches-habitación disponibles",
      "Noches-habitación ocupadas",
      "Ocupación",
      "Ingreso de habitaciones",
      "ADR",
      "RevPAR",
      "Reservas activas",
      "Reservas canceladas",
      "Tasa de cancelación",
      "Estancia promedio",
      "Anticipación promedio (días)",
      "Huéspedes",
      "Ingreso por reserva",
      "Participación de reserva directa"
    ],
    "writable": []
  },
  "INDICADORES_HABITACIONES": {
    "headerRow": 6,
    "headers": [
      "Mes",
      "Año",
      "Número de mes",
      "Código",
      "Tipo",
      "Habitaciones activas",
      "Noches disponibles",
      "Noches vendidas",
      "Ocupación",
      "Ingreso asignado",
      "ADR",
      "RevPAR",
      "Método"
    ],
    "writable": []
  },
  "OPERACION_DIARIA": {
    "headerRow": 6,
    "headers": [
      "Fecha",
      "Día",
      "Habitaciones disponibles",
      "Habitaciones ocupadas",
      "Ocupación",
      "Habitaciones con llegada",
      "Habitaciones con salida",
      "Habitaciones en estancia",
      "Limpiezas por salida",
      "Huéspedes alojados",
      "Adultos",
      "Niños",
      "Desayunos esperados",
      "Ingreso estimado de habitaciones",
      "ADR",
      "RevPAR",
      "Llegadas canceladas",
      "Operación"
    ],
    "writable": []
  },
  "ESTADO_HABITACIONES": {
    "headerRow": 5,
    "headers": [
      "Habitación",
      "Ocupación",
      "Salida",
      "Entrada",
      "Trabajo requerido",
      "Estado",
      "Responsable",
      "Inicio",
      "Terminación",
      "Incidencia activa",
      "Detalle",
      "Área responsable",
      "Actualizado"
    ],
    "writable": [
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M"
    ]
  },
  "REGISTRO_LIMPIEZA": {
    "headerRow": 5,
    "headers": [
      "Fecha y hora",
      "Habitación",
      "Acción",
      "Personal",
      "Trabajo",
      "Nota"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F"
    ]
  },
  "MOVIMIENTOS_CAJA": {
    "headerRow": 5,
    "headers": [
      "ID movimiento",
      "Fecha y hora",
      "Fecha operativa",
      "Movimiento",
      "Categoría",
      "Departamento",
      "Concepto",
      "Método de pago",
      "Monto",
      "Clave de reserva",
      "ID tour",
      "ID de compra",
      "Usuario",
      "Estado",
      "Comprobante",
      "Nota",
      "Actualizado",
      "Cancelado por",
      "Fecha de cancelación",
      "Motivo de cancelación",
      "Origen"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M",
      "N",
      "O",
      "P",
      "Q",
      "R",
      "S",
      "T",
      "U"
    ]
  },
  "TOURS": {
    "headerRow": 5,
    "headers": [
      "ID tour",
      "Fecha y hora",
      "Fecha del tour",
      "Tour",
      "Huésped",
      "Clave de reserva",
      "Cobrado por",
      "Precio de venta",
      "Costo proveedor",
      "Comisión repartible",
      "Parte hotel",
      "Parte recepción",
      "Total cobrado",
      "Saldo por cobrar",
      "Estado de cobro",
      "Pendiente proveedor",
      "Pendiente recepción",
      "Pendiente hotel",
      "Usuario",
      "Estado",
      "Nota",
      "Actualizado"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "S",
      "T",
      "U",
      "V"
    ]
  },
  "PAGOS_TOURS": {
    "headerRow": 5,
    "headers": [
      "ID pago tour",
      "Fecha y hora",
      "Fecha operativa",
      "ID tour",
      "Tipo de movimiento",
      "Método de pago",
      "Monto",
      "ID movimiento de caja",
      "Usuario",
      "Estado",
      "Comprobante",
      "Nota",
      "Actualizado"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M"
    ]
  },
  "CASHFLOW_PRONOSTICO": {
    "headerRow": 1,
    "headers": ["Fecha", "Monto de gasto", "Concepto", "Estado"],
    "writable": ["A", "B", "C", "D"]
  },
  "CIERRES_CAJA": {
    "headerRow": 5,
    "headers": [
      "ID cierre",
      "Fecha operativa",
      "Saldo inicial",
      "Entradas efectivo",
      "Salidas efectivo",
      "Efectivo esperado",
      "Efectivo contado",
      "Diferencia",
      "Entradas tarjeta",
      "Salidas tarjeta",
      "Entradas transferencia",
      "Salidas transferencia",
      "Total entradas",
      "Total salidas",
      "Neto del día",
      "Cerrado por",
      "Fecha y hora de cierre",
      "Estado",
      "Revisado por",
      "Nota"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "G",
      "P",
      "Q",
      "R",
      "S",
      "T"
    ]
  },
  "PERSONAL": {
    "headerRow": 5,
    "headers": [
      "ID empleado",
      "Nombre",
      "Departamento",
      "Puesto/Rol",
      "Correo de acceso",
      "Teléfono",
      "Tipo de pago",
      "Sueldo base",
      "Horas semanales",
      "Fecha de ingreso",
      "Estado",
      "Nota",
      "Actualizado"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M"
    ]
  },
  "TURNOS_PERSONAL": {
    "headerRow": 5,
    "headers": [
      "ID turno",
      "Semana (lunes)",
      "Fecha",
      "ID empleado",
      "Nombre",
      "Departamento",
      "Tipo de jornada",
      "Entrada",
      "Salida",
      "Descanso (min)",
      "Horas programadas",
      "Estado",
      "ID solicitud",
      "Nota",
      "Actualizado"
    ],
    "writable": [
      "A",
      "C",
      "D",
      "G",
      "H",
      "I",
      "J",
      "L",
      "M",
      "N",
      "O"
    ]
  },
  "SOLICITUDES_PERSONAL": {
    "headerRow": 5,
    "headers": [
      "ID solicitud",
      "Fecha y hora",
      "ID empleado",
      "Nombre",
      "Tipo de solicitud",
      "Fecha afectada",
      "Nueva fecha de descanso",
      "Motivo",
      "Estado",
      "Resuelto por",
      "Fecha de resolución",
      "Nota de resolución",
      "Actualizado"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M"
    ]
  },
  "ASISTENCIA_PERSONAL": {
    "headerRow": 5,
    "headers": [
      "ID registro",
      "ID empleado",
      "Fecha",
      "Entrada real",
      "Salida real",
      "Descanso (min)",
      "Horas trabajadas",
      "Estado",
      "Origen",
      "Nota",
      "Registrado por",
      "Actualizado"
    ],
    "writable": [
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L"
    ]
  }
})
export const HMS_CONFIG_RANGES = Object.freeze({
 hotel:'CONFIGURACION!A5:D14',
 departments:'CONFIGURACION!G5:J15',
 roles:'CONFIGURACION!L5:P12',
 rooms:'CONFIGURACION!A18:E',
 paymentMethods:'CONFIGURACION!G18:I21',
 financialCategories:'CONFIGURACION!K18:P38',
 staffOptions:'CONFIGURACION!G40:I62',
})
export const HMS_SYNC_TABLE='HMS_SYNC_STATE'
export const HMS_SYNC_RANGE='HMS_SYNC_STATE!A1:B1'

export function columnIndex(column){
 if(typeof column!=='string'||!/^[A-Z]{1,2}$/.test(column))throw Error('sheet_column')
 return [...column].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1
}
export function columnName(index){
 if(!Number.isInteger(index)||index<0||index>=702)throw Error('sheet_column')
 let out='',n=index+1
 while(n){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26)}
 return out
}
export function tableRange(table,endColumn,includeHeader=true){
 const def=HMS_TABLES[table]
 if(!def||!Object.hasOwn(HMS_TABLES,table))throw Error('sheet_table')
 const end=endColumn??columnName(def.headers.length-1)
 if(columnIndex(end)>=def.headers.length)throw Error('sheet_column')
 return table+'!A'+(def.headerRow+(includeHeader?0:1))+':'+end
}
export function validateHeader(table,header,endColumn){
 const def=HMS_TABLES[table]
 if(!def||!Object.hasOwn(HMS_TABLES,table))throw Error('sheet_table')
 const width=endColumn?columnIndex(endColumn)+1:def.headers.length
 if(width>def.headers.length||!Array.isArray(header)||def.headers.slice(0,width).some((h,i)=>(header[i]??'')!==h))throw Error('sheet_schema')
}
function cell(value){
 if(value===null)return {}
 if(typeof value==='number'&&Number.isFinite(value))return {userEnteredValue:{numberValue:value}}
 if(typeof value==='boolean')return {userEnteredValue:{boolValue:value}}
 if(typeof value==='string')return {userEnteredValue:{stringValue:value}}
 throw Error('sheet_value')
}
// Only internal, typed patches. No arbitrary Sheets requests are accepted by HTTP handlers.
// Preserve existing formatting, formulas outside writable columns, and data validation.
export function buildHmsUpdates(metadata,patches,{scope='operation'}={}){
 if(!['operation','sync'].includes(scope)||!Array.isArray(patches)||!patches.length)throw Error('sheet_patch')
 const sheets=new Map(metadata.map(s=>[s.properties.title,s.properties]))
 const seen=new Set(),requests=[]
 for(const patch of patches){
  const {table,row,values}=patch
  const def=Object.hasOwn(HMS_TABLES,table)?HMS_TABLES[table]:null
  const isState=scope==='sync'&&table===HMS_SYNC_TABLE
  if(!isState&&(!def||(scope==='sync'&&table!=='RESERVAS')))throw Error('sheet_table')
  const sheet=sheets.get(table)
  if(!sheet||!Number.isInteger(sheet.sheetId))throw Error('sheet_schema')
  if(!Number.isInteger(row)||row<(isState?1:def.headerRow+1)||(isState&&row!==1)||row>sheet.gridProperties.rowCount)throw Error('sheet_capacity')
  if(!values||typeof values!=='object'||Array.isArray(values)||!Object.keys(values).length)throw Error('sheet_patch')
  const entries=Object.entries(values).map(([col,value])=>{
   const i=columnIndex(col)
   const allowed=isState?i<=1:scope==='sync'?i<26:def.writable.includes(col)
   if(!allowed||i>=sheet.gridProperties.columnCount)throw Error('sheet_protected_column')
   const key=table+'!'+col+row
   if(seen.has(key))throw Error('sheet_duplicate_cell')
   seen.add(key)
   return [i,cell(value)]
  }).sort((a,b)=>a[0]-b[0])
  // Coalesce adjacent cells without touching gaps (which may contain formulas).
  for(let i=0;i<entries.length;){
   const start=entries[i][0],cells=[entries[i][1]];i++
   while(i<entries.length&&entries[i][0]===start+cells.length){cells.push(entries[i][1]);i++}
   requests.push({updateCells:{start:{sheetId:sheet.sheetId,rowIndex:row-1,columnIndex:start},rows:[{values:cells}],fields:'userEnteredValue'}})
  }
 }
 return requests
}

