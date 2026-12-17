import {randomUUID} from "node:crypto";
import {currentUser,getSheets,reply,spreadsheetId} from "./_shared.mjs";
import {readBudgets,budgetRow} from "./_budgets.mjs";
import {assignment,caseRows,cases,cell,leads,norm,read,reasons,reference,ensurePortfolioColumns} from "./_portfolio.mjs";

const fields={name:2,phone:3,document:4,member:5,origin:6,type:8,locality:10,birthDate:11,address:12,email:13,nextContact:14};
function summary({key,row}) {
  return {key,name:row[2],phone:row[3],doc:row[4],owner:row[1]||"",next:row[14]||"",history:row[7]||"",assigned:row[17]||"",worked:row[18]||"",fields:Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,row[i]||""]))};
}
function duplicates(entries) {
  const buckets=new Map(), pairs=[];
  for(const item of entries) {
    const keys=[norm(item.row[2]),String(item.row[3]||"").replace(/\D/g,""),String(item.row[4]||"").replace(/\D/g,"")].map((v,i)=>v && i+"-"+v).filter(Boolean);
    const previous=new Set(keys.flatMap(k=>buckets.get(k)||[]));
    for(const other of previous) {
      const matches=reasons(item.row,other.row);
      if(matches.length)pairs.push([item.key,other.key,matches.join(", ")]);
    }
    for(const k of keys){if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(item);}
  }
  return pairs;
}
export default async request=>{
  const user=currentUser(request);
  if(!user)return reply(401,{error:"Sesión no válida."});
  try {
    const admin=user.role==="admin", s=getSheets();
    await ensurePortfolioColumns(s);
    const entries=(await read(s,leads+"!A2:S")).map(reference).filter(e=>!e.row[9] && e.row[2] && (admin||norm(e.row[1])===norm(user.seller)));
    const index=new Map(entries.map(e=>[e.key,e]));
    const lookup=k=>{if(!index.has(k))throw Error("El contacto cambió. Actualizá la cartera y revisá la selección.");return index.get(k);};
    const sellers=admin?[...new Set((await read(s,"Usuarios!A2:G")).filter(r=>r[3]==="vendedor" && String(r[4]).toUpperCase()==="TRUE" && r[6]).map(r=>r[6]))]:[];
    const reviews=admin?await caseRows(s):[];
    if(request.method==="GET")return reply(200,{contacts:entries.map(summary),pairs:duplicates(entries),sellers,cases:reviews.filter(r=>r[1]==="Pendiente").map(r=>{
      const p=JSON.parse(r[3]);return {id:r[0],seller:r[2],proposal:p,matches:entries.filter(e=>reasons(e.row,[null,null,p.name,p.phone,p.document]).length).map(e=>e.key)};
    })});
    if(request.method!=="POST")return reply(405,{error:"Método no válido."});
    const b=await request.json(), now=new Date().toISOString(), writes=[];
    const changes=new Map();
    function transfer(entry,to){writes.push(...assignment(entry,to,now));if(entry.row[15])changes.set(entry.row[15],{id:entry.row[15],seller:to});}
    if(b.action==="assign" && admin){
      if(!Array.isArray(b.keys)||!b.keys.length||!Array.isArray(b.to)||!b.to.length||new Set(b.to).size!==b.to.length||b.to.some(x=>!sellers.includes(x)))throw Error("Revisá los contactos y destinos.");
      [...new Set(b.keys)].map(lookup).forEach((entry,i)=>transfer(entry,b.to[i%b.to.length]));
    }else if(b.action==="document"){
      const entry=lookup(b.key),doc=String(b.document||"").replace(/\D/g,"");
      if(!/^\d{6,12}$/.test(doc))throw Error("Ingresá una cédula válida.");
      writes.push(cell(leads,"E",entry.n,doc));
      if(entry.row[17] && doc!==entry.row[4])writes.push(cell(leads,"S",entry.n,now));
    }else if(b.action==="merge"){
      const keep=lookup(b.keep),drop=lookup(b.drop);
      if(keep===drop||!reasons(keep.row,drop.row).length)throw Error("Estos contactos ya no coinciden.");
      const owner=admin?b.owner:user.seller;
      if(!owner||![keep.row[1],drop.row[1]].includes(owner))throw Error("Elegí una de las responsables actuales.");
      if(![keep.row[14]||"",drop.row[14]||""].includes(b.next))throw Error("Elegí el seguimiento a conservar.");
      const id=keep.row[15]||randomUUID();
      transfer(keep,owner);
      const sourceId=drop.row[15];
      changes.set(id,{id,seller:owner});
      if(sourceId)changes.set(sourceId,{id,seller:owner});
      writes.push(cell(leads,"P",keep.n,id),cell(leads,"J",drop.n,"Fusionado "+now+" → "+id),cell(leads,"O",keep.n,b.next));
      for(const i of [3,4,6,8,10,11,12,13])if(!keep.row[i]&&drop.row[i])writes.push(cell(leads,String.fromCharCode(65+i),keep.n,drop.row[i]));
      if(!keep.row[5]||norm(drop.row[5])==="sí")writes.push(cell(leads,"F",keep.n,drop.row[5]||keep.row[5]||""));
      writes.push(cell(leads,"H",keep.n,[keep.row[7],drop.row[7],"Fusión de fichas · "+now.slice(0,10)].filter(Boolean).join("\n\n")));
      if(sourceId){const sales=await read(s,"Ventas!A2:F");sales.forEach((r,i)=>{if(r[1]===sourceId)writes.push(cell("Ventas","B",i+2,id));});}
    }else if(b.action==="resolve" && admin){
      const i=reviews.findIndex(r=>r[0]===b.id && r[1]==="Pendiente");
      if(i<0)throw Error("El caso ya fue resuelto.");
      if(b.decision==="assign"){
        const entry=lookup(b.key),p=JSON.parse(reviews[i][3]),owner=reviews[i][2];
        if(!sellers.includes(owner)||!reasons(entry.row,[null,null,p.name,p.phone,p.document]).length)throw Error("Revisá el contacto y la vendedora.");
        transfer(entry,owner);
        for(const k of b.fields||[])if(Object.hasOwn(fields,k)&&p[k])writes.push(cell(leads,String.fromCharCode(65+fields[k]),entry.n,p[k]));
        if(b.comment && p.comment)writes.push(cell(leads,"H",entry.n,[entry.row[7],p.comment+"\n"+now.slice(0,10)].filter(Boolean).join("\n\n")));
      }else if(b.decision!=="discard")throw Error("Decisión no válida.");
      writes.push(cell(cases,"B",i+2,b.decision==="assign"?"Reasignado":"Descartado"));
    }else return reply(403,{error:"Operación no permitida."});
    if(changes.size){
      const budgets=await readBudgets(s);
      for(const {budget,rowNumber} of budgets.entries){
        const change=changes.get(budget.leadId);if(!change)continue;
        budget.authorSeller??=budget.seller;
        if(budget.status==="Aprobado")budget.saleSeller??=budget.seller;
        budget.seller=change.seller;budget.leadId=change.id;
        writes.push({range:"Presupuestos!A"+rowNumber+":H"+rowNumber,values:[budgetRow(budget)]});
      }
    }
    if(writes.length)await s.spreadsheets.values.batchUpdate({spreadsheetId,requestBody:{valueInputOption:"RAW",data:writes}});
    return reply(200,{ok:true});
  }catch(e){console.error("Cartera",e.message);return reply(400,{error:e.response?"No se pudo actualizar la cartera.":e.message});}
};
