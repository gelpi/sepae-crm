import { currentUser, getSheets, LOCALITIES, reply, spreadsheetId } from "./_shared.mjs";
import { readBudgets } from "./_budgets.mjs";

const dateInputValue = (value) => {
  const text = String(value || "");
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const local = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : "";
};

export default async (request) => {
  const user = currentUser(request);
  if (!user) return reply(401, { error: "Sesión no válida." });
  try {
    const params = new URL(request.url).searchParams;
    const query = (params.get("q") || "").trim().toLowerCase();
    const contactId = params.get("id");
    const origin = params.get("origin") || "";
    const type = params.get("type") || "";
    const member = params.get("member") || "";
    const locality = params.get("locality") || "";
    const missing = params.get("missing") || "";
    const deleted = params.get("deleted") === "1" && user.role === "admin";
    const sheets = getSheets();
    const result = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Respuestas de formulario 1!A2:S" });
    const salesResult = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Ventas!A2:F" });
    const soldLeadIds = new Set((salesResult.data.values || []).map((row) => row[1]).filter(Boolean));
    const budgets = await readBudgets(sheets);
    budgets.entries.filter(({budget}) => budget.status === "Aprobado").forEach(({budget}) => soldLeadIds.add(budget.leadId));
    const allRows = (result.data.values ?? []).map((row, index) => ({ row, rowNumber: index + 2 }));
    const visibleRows = allRows.filter(({ row }) => (user.role === "admin" || String(row[1]).trim().toLowerCase() === String(user.seller).trim().toLowerCase()) && (deleted ? Boolean(row[9]) : !row[9]));
    const filteredRows = visibleRows.filter(({ row, rowNumber }) => {
      if (contactId && rowNumber !== Number(contactId)) return false;
      const searchable = [row[2], row[3], row[4], row[7], row[12], row[13]].join(" ").toLowerCase();
      const typeMatches = !type || (type === "Sin clasificar" ? !row[8] || row[8] === "Sin clasificar" : row[8] === type);
      const missingMatches = !missing || (missing === "assigned" ? row[17] && !row[18] : missing === "phone" ? !row[3] : missing === "birthDate" ? !dateInputValue(row[11]) : missing === "locality" ? !row[10] : true);
      return (!query || searchable.includes(query)) && (!origin || row[6] === origin) && typeMatches && (!member || row[5] === member) && (!locality || row[10] === locality) && missingMatches;
    });
    const contacts = filteredRows.slice().reverse().slice(0, 100).map(({ row, rowNumber }) => ({
      id: rowNumber,
      fecha: row[0] || "",
      vendedora: row[1] || "Sin asignar",
      nombre: row[2] || "Sin nombre",
      telefono: row[3] || "Sin teléfono",
      document: row[4] || "",
      origen: row[6] || "Sin origen",
      comentario: row[7] || "Sin comentarios",
      tipo: row[8] || "Sin clasificar",
      socio: row[5] || "Sin dato",
      localidad: row[10] || "Sin localidad",
      nacimiento: dateInputValue(row[11]),
      direccion: row[12] || "",
      email: row[13] || "",
      proximoContacto: dateInputValue(row[14]),
      crmId: row[15] || "",
      tieneVentas: soldLeadIds.has(row[15])
    }));
    const today = new Date().toLocaleDateString("en-CA");
    const options = (column, rows = visibleRows) => [...new Set(rows.map(({ row }) => row[column]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "es"));
    const types = [...new Set([...options(8), "Sin clasificar"])];
    return reply(200, { contacts, totalFiltered: filteredRows.length, filters: { origins: options(6, allRows), types, members: options(5), sellers: options(1), localities: LOCALITIES }, metrics: { total: visibleRows.length, hoy: visibleRows.filter(({ row }) => String(row[0]).startsWith(today)).length, conTelefono: visibleRows.filter(({ row }) => row[3]).length, sinClasificar: visibleRows.filter(({ row }) => !row[8] || row[8] === "Sin clasificar").length } });
  } catch (error) { console.error("Contacts error", error); return reply(500, { error: "No se pudieron cargar los contactos." }); }
};
