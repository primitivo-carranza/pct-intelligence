'use strict';
// This adapter constructs a new public document. Never spread a private master.
const fs=require('node:fs');
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const EMAIL=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const STRATEGY=/\b(?:solvencia|concurso de acreedores|prioridad|contactar|solicitar reuni[oó]n|evaluaci[oó]n PCT)\b/i;
const PROVINCES=['A Coruña','Álava','Albacete','Alicante','Almería','Asturias','Ávila','Badajoz','Barcelona','Bizkaia','Burgos','Cáceres','Cádiz','Cantabria','Castellón','Ceuta','Ciudad Real','Córdoba','Cuenca','Girona','Granada','Guadalajara','Gipuzkoa','Huelva','Huesca','Illes Balears','Jaén','La Rioja','Las Palmas','León','Lleida','Lugo','Madrid','Málaga','Melilla','Murcia','Navarra','Ourense','Palencia','Pontevedra','Salamanca','Santa Cruz de Tenerife','Segovia','Sevilla','Soria','Tarragona','Teruel','Toledo','Valencia','Valladolid','Zamora','Zaragoza'];
const ASSOCIATION_PERSON_EXCLUSIONS=new Set(['CIV-CA-017']);
// Curated public labels. The private group/identity fields also contain working
// instructions; do not copy or blindly truncate them into a public document.
const PUBLIC_GROUPS={CIV01:'Grupo Copisa',CIV02:'Grupo SANJOSE',CIV03:'Sorigué',CIV04:'Grupo Marco',CIV05:'Grupo Simetría',CIV06:'Grupo COPASA',CIV07:'Grupo Lantania',CIV08:'Grupo Lantania',CIV09:'Grupo Bertolín',CIV10:'Grupo Rubau',CIV11:'Rover Grupo',CIV12:'Copcisa Corp',CIV13:'Calaf Grup',CIV14:'Grupo Inexo','MEC-01':'CAMETO','MEC-02':'Cobra / VINCI','MEC-03':'Mutares','MEC-04':'GTM Grupo','MEC-05':'ISASTUR','MEC-06':'Grupo Premonor','MEC-07':'MEISA','MEC-09':'Grupo Serveo','MEC-10':'IMASA','MEC-11':'COSERMO','MEC-12':'EMYPRO','MEC-14':'Grupo GOMUR','MEC-15':'Cobra IS / VINCI',EL01:'Grupo ISASTUR',EL02:'Grupo Elecnor',EL03:'Cobra IS / VINCI',EL04:'Cobra IS / VINCI',EL05:'Eiffage',EL06:'COMSA Corporación',EL07:'Grupo SAMPOL',EL09:'Eiffage Energía Sistemas',EL11:'Voltan Group',EL12:'Negratín',EL13:'Grupo Cox',EL14:'Eiffage Energía Sistemas',EL15:'Grupo ImesAPI / VINCI',EL16:'Grupo FCC',EL17:'Grupo Marco'};
const PUBLIC_LEGAL_NAMES={'MEC-01':'Calderería y Mecanizados Tomelloso, S.L.','MEC-13':'Horta Coslada, S.L.','MEC-14':'Montajes Gomur, S.L.'};
function legalName(c){const label=text(c.public_legal_name||PUBLIC_LEGAL_NAMES[c.id]||c.legal_name);return /reconciliar|identificar sociedad|sociedad ofertante|no agregar|no sumar|no duplicar|confirmar/i.test(label)?'':label;}
function text(value){return typeof value==='string'?value.trim():'';}
function url(value){try{const u=new URL(text(value));if(!/^https?:$/.test(u.protocol)||u.username||u.password||EMAIL.test(u.href)||/linkedin\.com\/in\//i.test(u.href))return '';return u.href;}catch{return '';}}
function date(value){const s=text(value);return DATE.test(s)&&Number.isFinite(Date.parse(s))?s:null;}
function sources(row){return [...new Set([row.source_url,...(row.source_urls||[]),...(row.sources||[]).map(x=>x.url)].map(url).filter(Boolean))];}
function association(a,byId,asOf){
 if(ASSOCIATION_PERSON_EXCLUSIONS.has(a.id)||/persona/i.test(a.entity_scope||'')||/persona/i.test(a.status||''))return null;
 const info=byId.get(a.association_id);if(!info)return null;
 const directory=/directorio.*instaladores/i.test(a.status||'');
 const pending=/discordancia|continuidad.*confirmar/i.test(a.status||'');
 const historical=/vinculo_documentado2023/i.test(a.status||'');
 return {id:text(a.id),name:text(info.name),type:directory?'Directorio de instaladores':'Asociación o red',status:directory||pending?'Por confirmar':historical?'Histórica documentada':'Vínculo publicado',status_detail:directory?'Ficha de instalador; afiliación no acreditada.':pending?'Identidad o continuidad del vínculo pendiente de contraste.':historical?'Vínculo corporativo publicado; representación registrada en 2025.':'Vínculo publicado en la fuente; vigencia a reconfirmar.',member_entity:text(a.member_name),entity_scope:text(a.entity_scope||a.membership_scope),source:sources(a)[0]||url(info.website),verified_on:date(a.verified_at)||asOf};
}
function participation(p,events,companies,asOf,participationsById){
 const e=events.get(p.event_id),c=companies.get(p.company_id);if(!e||!c)throw Error('Relación de feria sin empresa o evento: '+p.id);
 const future=Boolean(p.future),isExhibitor=p.is_exhibitor===true;
 // Keep commercial exhibitions and explicitly pending future relations.
 // Employment, speakers, sponsors and visitors do not become exhibitors.
 if(!future&&(!isExhibitor||/empleo/i.test(p.participation_type||'')))return null;
 const edition=text(e.edition)||String(e.edition_year||'');
 const confirmationSource=url(p.confirmation_source_url);
 const historical=participationsById.get(p.historical_participation_id);
 const historicalSource=historical?sources(historical)[0]||'':'';
 const confirmedFuture=future&&p.status==='Confirmada'&&isExhibitor&&String(p.confirmed_edition||'')===edition&&Boolean(confirmationSource)&&Boolean(date(e.start_date)&&date(e.end_date));
 const status=future?(confirmedFuture?'Próxima confirmada':'Por confirmar'):'Histórica confirmada';
 const scope=text(p.entity_scope||p.identity_scope);
 const booth=future&&!confirmedFuture?'':[text(p.hall),text(p.stand)].filter(Boolean).join(' · ');
 const publicNote=confirmedFuture?'Exposición confirmada mediante fuente explícita de esta edición. La confirmación del expositor no constituye una reunión concertada.':future?(historicalSource?'Edición a vigilar. La fuente enlazada documenta una participación anterior; no confirma exposición, stand ni reunión futura.':'Edición a vigilar. La fuente de seguimiento no confirma exposición, stand ni reunión futura.'):'La evidencia identifica al expositor publicado. Una presencia de grupo o filial no acredita asistencia individual de la sociedad del directorio.';
 const sourceType=confirmedFuture?'Confirmación de esta edición':future?(historicalSource?'Antecedente histórico':'Fuente del seguimiento'):'Expositor';
 return {id:text(p.id),company_id:text(p.company_id),company_name:text(c.candidate),event_id:text(e.id),event_name:text(e.name),edition,start_date:date(e.start_date),end_date:date(e.end_date),city:text(e.city),country:text(e.country),venue:text(e.venue),event_type:'Feria o exposición sectorial',exhibitor_status:status,booth,exhibitor_entity:text(p.exhibitor_name||p.participating_name),entity_scope:scope,exhibitor_source:confirmedFuture?confirmationSource:future&&historicalSource?historicalSource:sources(p)[0]||'',exhibitor_source_type:sourceType,event_date_source:sources(e)[0]||url(e.website),source_date:date(p.source_date),verified_on:date(p.verified_at)||asOf,public_note:publicNote};
}
function assertPublic(out){
 const rootKeys=new Set(['schemaVersion','revision','observatoryId','title','updatedAt','coverageNote','companies','participations','fair_watchlist','coverage','sources','updates']);
 const companyKeys=new Set(['id','name','legal_name','nif','group','city','provinces','website','disciplines','specialty','verified_on','associations','references']);
 const assocKeys=new Set(['id','name','type','status','status_detail','member_entity','entity_scope','source','verified_on']);
 const refKeys=new Set(['project','year','source']);
 const partKeys=new Set(['id','company_id','company_name','event_id','event_name','edition','start_date','end_date','city','country','venue','event_type','exhibitor_status','booth','exhibitor_entity','entity_scope','exhibitor_source','exhibitor_source_type','event_date_source','source_date','verified_on','public_note']);
 const watchKeys=new Set(['id','event_name','edition','start_date','end_date','city','country','venue','status','companies_to_check','source','public_note']);
 const check=(o,keys)=>{for(const k of Object.keys(o))if(!keys.has(k))throw Error('Campo no permitido en publicación: '+k);};
 check(out,rootKeys);
 const ids=new Set();for(const c of out.companies){check(c,companyKeys);if(ids.has(c.id))throw Error('Empresa duplicada');ids.add(c.id);c.associations.forEach(a=>check(a,assocKeys));c.references.forEach(r=>check(r,refKeys));}
 out.participations.forEach(p=>{check(p,partKeys);if(!ids.has(p.company_id))throw Error('Empresa de feria desconocida');if(p.exhibitor_status==='Por confirmar'&&p.booth)throw Error('Stand futuro heredado');});
 (out.fair_watchlist||[]).forEach(w=>check(w,watchKeys));
 const serialized=JSON.stringify(out);
 if(EMAIL.test(serialized))throw Error('Email detectado en datos públicos');
 if(/\+\d[\d ()-]{7,}/.test(serialized))throw Error('Posible teléfono detectado en datos públicos');
 if(/"(?:contacts|contact_name|contact_role|contact_status|email|phone|userNotes|notes|priority|priority_num|visit_priority|financial_flags|commercial_fit|capacity_status|level|alerts|baseline|research_blocks|visit_agenda|pct_owner|meeting_notes)"\s*:/i.test(serialized))throw Error('Campo privado en datos públicos');
 // Free text fields are still reviewed; allowlists do not make text public automatically.
 for(const c of out.companies)for(const value of [c.name,c.legal_name,c.group,c.city,c.specialty,...c.associations.flatMap(a=>[a.name,a.member_entity,a.entity_scope])])if(EMAIL.test(value)||STRATEGY.test(value)||/\+\d[\d ()-]{7,}/.test(value))throw Error('Texto no apto para publicar en '+c.id);
 return out;
}
function sanitize(master,previous=null){
 if(!master||master.radar_id!=='PCT-SUBCONTRACTORS-ES'||!Array.isArray(master.companies)||!Array.isArray(master.events)||!Array.isArray(master.participations))throw Error('Maestro ES incompatible');
 const asOf=date(master.as_of);if(!asOf)throw Error('Fecha del maestro no válida');
 const byId=new Map(master.companies.map(c=>[c.id,c]));if(byId.size!==master.companies.length)throw Error('IDs duplicados');
 const assocById=new Map((master.associations||[]).map(a=>[a.id,a]));
 const events=new Map(master.events.map(e=>[e.id,e]));
 const companies=master.companies.map(c=>({id:text(c.id),name:text(c.candidate),legal_name:legalName(c),nif:text(c.nif),group:text(c.public_group||PUBLIC_GROUPS[c.id]),city:text(c.city),provinces:text(c.province).split(/\s*\/\s*/).filter(Boolean),website:url(c.website),disciplines:(c.disciplines||[]).map(text).filter(Boolean),specialty:(c.disciplines||[]).map(text).filter(Boolean).join(' · '),verified_on:date(c.last_checked_at)||asOf,associations:(master.company_associations||[]).filter(a=>a.company_id===c.id).map(a=>association(a,assocById,asOf)).filter(Boolean),references:(c.contracts||[]).filter(r=>url(r.source_url)).map(r=>({project:text(r.project),year:Number.isInteger(r.year)?r.year:null,source:url(r.source_url)}))}));
 const participationsById=new Map(master.participations.map(p=>[p.id,p]));
 const participations=master.participations.map(p=>participation(p,events,byId,asOf,participationsById)).filter(Boolean);
 const fair_watchlist=master.events.filter(e=>e.future===true).map(e=>({id:text(e.id),event_name:text(e.name),edition:text(e.edition)||String(e.edition_year||''),start_date:date(e.start_date),end_date:date(e.end_date),city:text(e.city),country:text(e.country),venue:text(e.venue),status:date(e.start_date)?'Calendario publicado; consultar participación por empresa':'Fechas por confirmar',companies_to_check:[...new Set(participations.filter(p=>p.event_id===e.id).map(p=>p.company_name))].join(' / '),source:sources(e)[0]||url(e.website),public_note:'Calendario general de vigilancia. La fecha del certamen no acredita asistencia de una empresa ni una reunión concertada.'})).sort((a,b)=>(a.start_date||'9999').localeCompare(b.start_date||'9999'));
 if(previous&&previous.observatoryId!=='pct-contractors-es')throw Error('El feed previo no corresponde a España');
 const revision=previous&&Number.isInteger(previous.revision)?previous.revision+1:1;
 const updates=(previous?.updates||[]).filter(u=>date(u.date)&&u.date!==asOf).map(u=>({id:text(u.id),date:date(u.date),title:text(u.title),summary:text(u.summary)}));
 updates.push({id:'es-public-'+asOf,date:asOf,title:previous?'Revisión del directorio público español':'Edición inicial del directorio público español',summary:companies.length+' empresas, '+companies.reduce((n,c)=>n+c.associations.length,0)+' vínculos asociativos o de directorio, '+participations.length+' relaciones con ferias y '+fair_watchlist.length+' eventos futuros de vigilancia. Participaciones futuras confirmadas: '+participations.filter(p=>p.exhibitor_status==='Próxima confirmada').length+'.'});
 const out={schemaVersion:1,revision,observatoryId:'pct-contractors-es',title:'PCT Observatorio de subcontratistas españoles',updatedAt:asOf,coverageNote:'Directorio de fuentes públicas para obra civil y montaje industrial. La inclusión y las referencias publicadas no acreditan capacidad actual, solvencia ni disponibilidad para un contrato superior a 10 M€.',companies,participations,fair_watchlist,coverage:PROVINCES.map(province=>({province,companies:companies.filter(c=>c.provinces.includes(province)).length})),sources:[{name:'Registro Integrado Industrial (RII)',url:'https://industria.serviciosmin.gob.es/RII/UI/Gestion/ConsultaPublicaDivisiones_B_C.aspx',purpose:'Consultar habilitaciones industriales por entidad y actividad. La inscripción no acredita solvencia ni un importe contractual.'},{name:'Registro de Empresas Acreditadas (REA)',url:'https://expinterweb.mites.gob.es/rea/',purpose:'Consultar acreditación para intervenir como contratista o subcontratista en construcción; comprobar la sociedad y la vigencia.'},{name:'Plataforma de Contratación del Sector Público',url:'https://contrataciondelestado.es/',purpose:'Consultar adjudicaciones y entidades. Diferenciar adjudicación individual, UTE e inversión total.'}],updates};
 return assertPublic(out);
}
module.exports={sanitize,assertPublic};
if(require.main===module){const [input,output,previous]=process.argv.slice(2);if(!input||!output)throw Error('Uso: node scripts/export_contractors_es_public.cjs maestro-es-privado.json data/contractors-es.json [feed-publico-anterior.json]');const out=sanitize(JSON.parse(fs.readFileSync(input,'utf8')),previous?JSON.parse(fs.readFileSync(previous,'utf8')):null);fs.writeFileSync(output,JSON.stringify(out,null,2)+'\n');console.log('Publicadas localmente '+out.companies.length+' fichas y '+out.participations.length+' relaciones de feria; sin contactos, evaluaciones ni seguimiento privado.');}
