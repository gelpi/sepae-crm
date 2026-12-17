import "./portfolio.css";
import {useEffect,useState} from "react";
type Lead={key:string;name:string;phone:string;doc:string;owner:string;next:string;history:string;worked:string;fields:Record<string,string>};
type Review={id:string;seller:string;proposal:Record<string,string>;matches:string[]};
type Data={contacts:Lead[];sellers:string[];pairs:[string,string,string][];cases:Review[]};
const labels:Record<string,string>={name:"Nombre",phone:"Teléfono",document:"Cédula",member:"Socio",origin:"Origen",type:"Clasificación",locality:"Localidad",birthDate:"Nacimiento",address:"Dirección",email:"Email",nextContact:"Próximo contacto"};
export default function Portfolio({token,admin,refresh}:{token:string;admin:boolean;refresh:()=>void}){
  const [data,setData]=useState<Data>(),[error,setError]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState("");
  const [tab,setTab]=useState(admin?"Repartir":"Posibles duplicados"),[q,setQ]=useState(""),[source,setSource]=useState("*"),[kind,setKind]=useState(""),[city,setCity]=useState("");
  const [keys,setKeys]=useState<string[]>([]),[to,setTo]=useState<string[]>([]),[cross,setCross]=useState(false);
  async function api(body?:unknown){
    const r=await fetch("/.netlify/functions/portfolio",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    const result=await r.json();if(!r.ok)throw Error(result.error||"No se pudo consultar la cartera.");return result;
  }
  async function load(){setData(await api());setKeys([]);}
  useEffect(()=>{load().catch(e=>setError(e.message));},[token]);
  async function save(body:unknown){if(busy)return;setBusy(true);setError("");setMsg("");try{await api(body);await load();refresh();setMsg("Cambios guardados.");}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const alerts=<>{error&&<p role="alert">{error} <button onClick={()=>load().then(()=>setError("")).catch(e=>setError(e.message))}>Actualizar</button></p>}{msg&&<p role="status">{msg}</p>}</>;
  if(!data)return <section>{alerts}{!error&&"Cargando cartera…"}</section>;
  const visible=data.contacts.filter(c=>(source==="*"||c.owner===source)&&(!kind||kind===c.fields.type)&&(!city||city===c.fields.locality)&&[c.name,c.phone,c.doc].join(" ").toLowerCase().includes(q.toLowerCase()));
  const byKey=new Map(data.contacts.map(c=>[c.key,c]));
  const selected=visible.filter(c=>keys.includes(c.key));
  const pairs=data.pairs.filter(([a,b])=>!admin||(byKey.get(a)?.owner!==byKey.get(b)?.owner)===cross);
  const toggle=(values:string[],v:string)=>values.includes(v)?values.filter(x=>x!==v):[...values,v];
  return <section className="portfolio"><h1>Cartera</h1>{alerts}<fieldset disabled={busy}><div className="budget-actions">{(admin?["Repartir","Posibles duplicados","Altas en revisión"]:["Posibles duplicados"]).map(t=><button type="button" className={tab===t?"primary":"budget-secondary"} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div>
  {tab==="Repartir"&&<><h2>Reasignación masiva</h2><div className="budget-form-grid">
  <input placeholder="Buscar contacto" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Cartera de origen" value={source} onChange={e=>setSource(e.target.value)}><option value="*">Todas las carteras</option><option value="">Sin asignar</option>{[...new Set(data.contacts.map(c=>c.owner).filter(Boolean))].sort().map(x=><option key={x}>{x}</option>)}</select>
  {([["type",kind,setKind,"Todas las clasificaciones"],["locality",city,setCity,"Todas las localidades"]] as const).map(([field,value,set,label])=><select key={field} aria-label={label} value={value} onChange={e=>set(e.target.value)}><option value="">{label}</option>{[...new Set(data.contacts.map(c=>c.fields[field]).filter(Boolean))].sort().map(x=><option key={x}>{x}</option>)}</select>)}</div>
  <label><input type="checkbox" checked={!!visible.length&&selected.length===visible.length} onChange={e=>setKeys(e.target.checked?visible.map(c=>c.key):[])}/> Seleccionar los {visible.length} resultados</label>
  <div className="budget-contact-picker">{visible.map(c=><label key={c.key}><input type="checkbox" checked={keys.includes(c.key)} onChange={()=>setKeys(toggle(keys,c.key))}/> {c.name} · {c.owner||"Sin asignar"}</label>)}</div>
  <h3>Distribuir entre</h3>{data.sellers.map(s=><label key={s}><input type="checkbox" checked={to.includes(s)} onChange={()=>setTo(toggle(to,s))}/> {s}</label>)}
  <p>{to.map((s,i)=>s+" · "+selected.filter((_,j)=>j%to.length===i).length).join(" / ")}</p>
  <button className="primary" disabled={!selected.length||!to.length} onClick={()=>{if(confirm("¿Confirmar el reparto de "+selected.length+" contactos entre "+to.join(", ")+"?"))save({action:"assign",keys:selected.map(c=>c.key),to});}}>Confirmar reparto</button></>}
  {tab==="Posibles duplicados"&&<>{admin&&<label><input type="checkbox" checked={cross} onChange={e=>setCross(e.target.checked)}/> Entre distintas vendedoras</label>}{!pairs.length&&<p>No hay coincidencias en esta vista.</p>}{pairs.map(([a,b,why])=><details key={a+b}><summary>{byKey.get(a)?.name} / {byKey.get(b)?.name} · {why}</summary><Merge a={byKey.get(a)!} b={byKey.get(b)!} save={save}/></details>)}</>}
  {tab==="Altas en revisión"&&<>{!data.cases.length&&<p>No hay altas pendientes de revisión.</p>}{data.cases.map(r=><details key={r.id}><summary>{r.proposal.name} · solicitada por {r.seller}</summary>{r.matches.map(k=><ReviewForm key={k} lead={byKey.get(k)!} review={r} save={save}/>)}<button onClick={()=>{if(confirm("¿Descartar esta propuesta?"))save({action:"resolve",id:r.id,decision:"discard"});}}>Descartar propuesta</button></details>)}</>}</fieldset></section>;
}
type Save=(body:unknown)=>Promise<void>;
function Merge({a,b,save}:{a:Lead;b:Lead;save:Save}){
 const [keep,setKeep]=useState(a.key),[owner,setOwner]=useState(a.owner||b.owner),[next,setNext]=useState(a.next||b.next);
 return <>{[a,b].map(c=><div key={c.key}><p><b>{c.name}</b> · {c.owner} · {c.phone}</p><form onSubmit={e=>{e.preventDefault();save({action:"document",key:c.key,document:new FormData(e.currentTarget).get("doc")});}}><label>Cédula <input name="doc" defaultValue={c.doc} required/></label> <button>Guardar cédula</button></form><p>{c.history}</p></div>)}<label>Conservar ficha <select value={keep} onChange={e=>setKeep(e.target.value)}>{[a,b].map(c=><option key={c.key} value={c.key}>{c.name} · fila {c.key.split("-")[0]}</option>)}</select></label><label>Responsable <select value={owner} onChange={e=>setOwner(e.target.value)}>{[...new Set([a.owner,b.owner])].map(x=><option key={x}>{x}</option>)}</select></label><label>Próximo contacto <select value={next} onChange={e=>setNext(e.target.value)}>{[...new Set([a.next,b.next])].map(x=><option key={x} value={x}>{x||"Sin fecha"}</option>)}</select></label><button onClick={()=>{if(confirm("¿Fusionar estas fichas y conservar la seleccionada con sus datos y ambos historiales?"))save({action:"merge",keep,drop:keep===a.key?b.key:a.key,owner,next});}}>Fusionar fichas</button></>;
}
function ReviewForm({lead,review,save}:{lead:Lead;review:Review;save:Save}){
 const [fields,setFields]=useState<string[]>([]),[comment,setComment]=useState(true);
 return <div><h3>{lead.name} · {lead.owner}</h3><p>Próximo contacto · {lead.next||"Sin fecha"}</p><p>Historial · {lead.history||"Sin gestiones registradas"}</p><p>Última gestión registrada desde el reparto · {lead.worked||"Sin registro"}</p>{Object.keys(labels).filter(k=>review.proposal[k]&&review.proposal[k]!==lead.fields[k]).map(k=><label key={k}><input type="checkbox" checked={fields.includes(k)} onChange={e=>setFields(e.target.checked?[...fields,k]:fields.filter(x=>x!==k))}/> {labels[k]} · {lead.fields[k]||"Vacío"} → {review.proposal[k]}</label>)}{review.proposal.comment&&<label><input type="checkbox" checked={comment} onChange={e=>setComment(e.target.checked)}/> Agregar comentario · {review.proposal.comment}</label>}<button onClick={()=>{if(confirm("¿Asignar a "+review.seller+" y aplicar los cambios seleccionados?"))save({action:"resolve",decision:"assign",id:review.id,key:lead.key,fields,comment});}}>Asignar a {review.seller}</button></div>;
}
