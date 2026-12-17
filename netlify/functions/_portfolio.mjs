import { createHash } from "node:crypto";
import { spreadsheetId } from "./_shared.mjs";
export const leads = "Respuestas de formulario 1";
export const cases = "Revisiones CRM";
export const norm = v => String(v || "").trim().replace(/\s+/g," ").toLocaleLowerCase("es");
const digits = v => String(v || "").replace(/\D/g,"");
export function reasons(a,b) {
  const ci = digits(a[4]), other = digits(b[4]);
  if (/^\d{6,12}$/.test(ci) && /^\d{6,12}$/.test(other) && ci !== other) return [];
  return [ci && ci === other && "Cédula", digits(a[3]) && digits(a[3]) === digits(b[3]) && "Teléfono", norm(a[2]) && norm(a[2]) === norm(b[2]) && "Nombre"].filter(Boolean);
}
export const read = async (s,range) => (await s.spreadsheets.values.get({spreadsheetId,range})).data.values || [];
export function reference(row,i) {
  const stamp=createHash("sha256").update(JSON.stringify(row)).digest("hex").slice(0,24);
  return {key:i+2+"-"+stamp, n:i+2,row};
}
export async function caseRows(s,create=false) {
  const meta=await s.spreadsheets.get({spreadsheetId,fields:"sheets.properties"});
  if (!meta.data.sheets.some(x=>x.properties.title===cases)) {
    if (!create) return [];
    await s.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[{addSheet:{properties:{title:cases}}}]}});
  }
  const rows=await read(s,cases+"!A1:D");
  if(!rows.length && create) await s.spreadsheets.values.update({spreadsheetId,range:cases+"!A1:D1",valueInputOption:"RAW",requestBody:{values:[["ID","Estado","Vendedora","Propuesta"]]}});
  return rows.slice(1);
}
export async function queueCase(s,seller,proposal) {
  const id=createHash("sha256").update(JSON.stringify([seller,proposal])).digest("hex");
  const rows=await caseRows(s,true);
  if (!rows.some(r=>r[0]===id && r[1]==="Pendiente")) await s.spreadsheets.values.append({spreadsheetId,range:cases+"!A:D",valueInputOption:"RAW",requestBody:{values:[[id,"Pendiente",seller,JSON.stringify(proposal)]]}});
}
export const cell=(sheet,col,n,value)=>({range:sheet+"!"+col+n,values:[[value]]});
export async function ensurePortfolioColumns(s) {
  const result = await s.spreadsheets.get({spreadsheetId,fields:"sheets.properties"});
  const sheet = result.data.sheets.find(x=>x.properties.title===leads)?.properties;
  if (sheet?.gridProperties?.columnCount < 19) {
    await s.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[{appendDimension:{sheetId:sheet.sheetId,dimension:"COLUMNS",length:19-sheet.gridProperties.columnCount}}]}});
  }
  const headers = await read(s,leads+"!Q1:S1");
  const expected = ["Vendedora de alta","Asignado el","Trabajado el"];
  if ((headers[0]||[]).some((value,i)=>value && value!==expected[i])) throw Error("Las columnas Q a S ya contienen otros datos. Revisá la configuración antes de repartir.");
  if(expected.some((value,i)=>headers[0]?.[i]!==value)) await s.spreadsheets.values.update({spreadsheetId,range:leads+"!Q1:S1",valueInputOption:"RAW",requestBody:{values:[expected]}});
}
export function assignment(entry,seller,now) {
  const {row,n}=entry;
  if(norm(row[1])===norm(seller))return [];
  return [cell(leads,"B",n,seller),cell(leads,"Q",n,row[16]||row[1]||"Sin asignar"),cell(leads,"R",n,now),cell(leads,"S",n,"")];
}
