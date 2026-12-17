import { currentUser, getSheets, LOCALITIES, reply, spreadsheetId } from "./_shared.mjs";
import { randomUUID } from "node:crypto";
import { contactChannels } from "./_contact-validation.mjs";

import {read,leads,reasons,queueCase} from "./_portfolio.mjs";
const digits = (value) => String(value || "").replace(/\D/g, "");
export default async (request) => {
  const user = currentUser(request);
  if (!user) return reply(401, { error: "Sesión no válida." });
  if (request.method !== "POST") return reply(405, { error: "Método no permitido." });
  try {
    const body = await request.json();
    const name = String(body.name || "").trim(); const document = digits(body.document);
    const { phone, address, error } = contactChannels(body);
    const seller = user.role === "admin" ? String(body.seller || "").trim() : user.seller;
    if (name.length < 3) return reply(400, { error: "Ingresá nombre y apellido." });
    if (error) return reply(400, { error });
    if (document && (document.length < 6 || document.length > 12)) return reply(400, { error: "La cédula no parece válida." });
    if (!seller) return reply(400, { error: "No se pudo asignar la vendedora." });
    if (body.locality && !LOCALITIES.includes(body.locality)) return reply(400, { error: "Elegí una localidad válida." });
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) return reply(400, { error: "Ingresá un email válido." });
    if (body.nextContact && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.nextContact))) return reply(400, { error: "Elegí una fecha válida para el próximo contacto." });
    const sheets = getSheets(); const existing = await read(sheets, leads+"!A2:P");
    const duplicates = existing.filter(row => !row[9] && reasons(row,[null,null,name,phone,document]).length);
    if (duplicates.length) {
      await queueCase(sheets,seller,{...body,name,phone,document,address});
      return reply(409,{duplicate:true,error:`Coincidencia con un contacto de ${duplicates[0][1] || "la cartera sin asignar"} (${reasons(duplicates[0],[null,null,name,phone,document]).join(", ")}). Tu propuesta quedó en revisión.`});
    }
    await sheets.spreadsheets.values.append({ spreadsheetId, range: "Respuestas de formulario 1!A:P", valueInputOption: "USER_ENTERED", insertDataOption: "INSERT_ROWS", requestBody: { values: [[new Date().toISOString(), seller, name, phone, document, body.member || "", body.origin || "", body.comment || "", body.type === "Sin clasificar" ? "" : body.type || "", "", body.locality || "", body.birthDate || "", address, String(body.email || "").trim(), body.nextContact || "", randomUUID()]] } });
    return reply(201, { ok: true });
  } catch (error) { console.error("Contact create error", error); return reply(500, { error: "No se pudo guardar el contacto." }); }
};
