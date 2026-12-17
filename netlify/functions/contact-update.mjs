import { currentUser, getSheets, LOCALITIES, reply, spreadsheetId } from "./_shared.mjs";
import { contactChannels } from "./_contact-validation.mjs";
const digits = (value) => String(value || "").replace(/\D/g, "");
export default async (request) => {
  const user = currentUser(request); if (!user) return reply(401, { error: "Sesión no válida." });
  try {
    const body = await request.json(); const rowNumber = Number(body.id);
    if (!Number.isInteger(rowNumber) || rowNumber < 2) return reply(400, { error: "Contacto no válido." });
    const sheets = getSheets(); const read = await sheets.spreadsheets.values.get({ spreadsheetId, range: `Respuestas de formulario 1!A${rowNumber}:S${rowNumber}` }); const row = read.data.values?.[0];
    if (!row) return reply(404, { error: "Contacto no encontrado." });
    if (user.role !== "admin" && String(row[1]).trim().toLowerCase() !== String(user.seller).trim().toLowerCase()) return reply(403, { error: "No podés modificar este contacto." });
    if (body.action === "delete") { await sheets.spreadsheets.values.update({ spreadsheetId, range: `Respuestas de formulario 1!J${rowNumber}`, valueInputOption: "RAW", requestBody: { values: [[new Date().toISOString()]] } }); return reply(200, { ok: true }); }
    if (String(row[9] || "").startsWith("Fusionado ")) return reply(400, { error: "Esta ficha fue fusionada. Usá el contacto que se conservó." });
    if (body.action === "restore" && user.role === "admin") { await sheets.spreadsheets.values.clear({ spreadsheetId, range: `Respuestas de formulario 1!J${rowNumber}` }); return reply(200, { ok: true }); }
    if (body.action === "follow-up" || body.action === "reschedule") {
      if (row[9]) return reply(400, { error: "El contacto está eliminado." });
      if (body.action === "reschedule") {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Montevideo" }).format(new Date());
        const date = String(body.nextContact || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date || date <= today) return reply(400, { error: "Elegí una fecha futura para reprogramar." });
      }
      const note = body.action === "reschedule" ? "Seguimiento reprogramado." : String(body.newComment || "").trim();
      if (!note) return reply(400, { error: "Contá brevemente qué hiciste para cerrar la gestión." });
      if (body.nextContact && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.nextContact))) return reply(400, { error: "Elegí una fecha válida para el próximo contacto." });
      const followUpNote = body.nextContact ? `Próximo contacto programado para ${body.nextContact}.` : "Seguimiento cerrado.";
      const values = Array.from({ length:16 }, (_, index) => row[index] || "");
      values[7] = `${row[7] || ""}${row[7] ? "\n\n" : ""}${note}\n${followUpNote}\n${new Date().toLocaleDateString("es-UY")}`;
      values[8] = body.type === "Sin clasificar" ? "" : body.type || row[8] || "";
      values[14] = body.nextContact || "";
      const worked = row[17] && body.action === "follow-up";
      if(worked)values.push(row[16]||"",row[17],new Date().toISOString());
      await sheets.spreadsheets.values.update({ spreadsheetId, range: `Respuestas de formulario 1!A${rowNumber}:${worked?"S":"P"}${rowNumber}`, valueInputOption: "USER_ENTERED", requestBody: { values:[values] } });
      return reply(200, { ok: true });
    }
    const name = String(body.name || "").trim(), document = digits(body.document);
    const { phone, address, error } = contactChannels(body);
    if (error) return reply(400, { error });
    if (name.length < 3 || (document && (document.length < 6 || document.length > 12))) return reply(400, { error: "Revisá nombre y cédula." });
    if (body.locality && !LOCALITIES.includes(body.locality)) return reply(400, { error: "Elegí una localidad válida." });
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) return reply(400, { error: "Ingresá un email válido." });
    if (body.nextContact && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.nextContact))) return reply(400, { error: "Elegí una fecha válida para el próximo contacto." });
    const appendComment = String(body.newComment || "").trim();
    const followUpNote = body.followUp === "date" && body.nextContact ? `Próximo contacto programado para ${body.nextContact}.` : body.followUp === "" ? "Seguimiento cerrado." : "";
    const evolution = [appendComment, followUpNote].filter(Boolean).join("\n");
    const comment = evolution ? `${row[7] || ""}${row[7] ? "\n\n" : ""}${evolution}\n${new Date().toLocaleDateString("es-UY")}` : row[7] || "";
    const values = [[row[0], row[1], name, phone, document, body.member || "", body.origin || "", comment, body.type === "Sin clasificar" ? "" : body.type || "", row[9] || "", body.locality || "", body.birthDate || "", address, String(body.email || "").trim(), body.nextContact || "", row[15] || ""]];
    const worked=row[17] && (appendComment || [2,3,4,5,6,8,10,11,12,13].some(i=>String(values[0][i]||"")!==String(row[i]||"")));
    if(worked)values[0].push(row[16]||"",row[17],new Date().toISOString());
    await sheets.spreadsheets.values.update({ spreadsheetId, range: `Respuestas de formulario 1!A${rowNumber}:${worked?"S":"P"}${rowNumber}`, valueInputOption: "USER_ENTERED", requestBody: { values } }); return reply(200, { ok: true });
  } catch (error) { console.error("Contact update error", error); return reply(500, { error: "No se pudo actualizar el contacto." }); }
};
