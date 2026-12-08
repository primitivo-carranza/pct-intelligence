'use strict';
const fs=require('node:fs');
const core=require('../contractors-core.js');
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
function sanitize(master){
 core.validate(master);
 const companyFields=['id','name','group','city','land','land_code','website','specialty','discipline','scope_status','selection_group','count_as_company','alias_of','capacity_status','capacity_evidence','capacity_source','company_source','verified_on'];
 const eventFields=['id','company_id','company_name','event_name','edition','start_date','end_date','city','venue','event_type','exhibitor_status','booth','exhibitor_entity','exhibitor_source','event_date_source','source_date','verified_on','public_note'];
 const out={schemaVersion:1,revision:master.revision,observatoryId:master.observatoryId,title:master.title,updatedAt:master.updatedAt,coverageNote:'Lista de prospección; capacidad actual de paquetes >10 y <70 M€ por sociedad pendiente de cualificación.',companies:master.companies.map(c=>({...pick(c,companyFields),associations:(c.associations||[]).map(a=>pick(a,['id','name','type','status','status_detail','member_entity','entity_scope','source','verified_on'])),certifications:(c.certifications||[]).map(a=>pick(a,['id','name','status','source','verified_on']))})),participations:(master.participations||[]).map(p=>pick(p,eventFields)),fair_watchlist:(master.fair_watchlist||[]).map(w=>pick(w,['event_name','edition','start_date','end_date','city','venue','status','companies_to_check','source','public_note'])),coverage:(master.coverage||[]).map(c=>pick(c,['land','code','civil_org','civil_url','electrical_org','electrical_url','companies','scope','civil_source','electrical_source','verified_on'])),sources:(master.sources||[]).map(s=>pick(s,['name','purpose','url','type'])),updates:(master.updates||[]).map(u=>({id:u.id,date:u.date,title:u.title,summary:u.public_summary||'Revisión de empresas, especialidades, asociaciones y participaciones en ferias con fuentes públicas.',pending:'Capacidad contractual por sociedad y disponibilidad por confirmar. Cobertura regional no exhaustiva.'}))};
 const serialized=JSON.stringify(out,null,2)+'\n';
 if(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized))throw Error('Se ha detectado un email en la exportación pública. Revisar la fuente.');
 if(/"(?:contacts|userNotes|new_contacts|priority|visit_priority|phone|email|notes|outreach_status)"\s*:/i.test(serialized))throw Error('Se ha detectado un campo privado en la exportación pública.');
 return out;
}
module.exports={sanitize};
if(require.main===module){
 const [, ,input,output]=process.argv;
 if(!input||!output){console.error('Uso: node scripts/export_contractors_public.cjs master-privado.json data/contractors-de.json');process.exit(1);}
 const out=sanitize(JSON.parse(fs.readFileSync(input,'utf8')));
 fs.writeFileSync(output,JSON.stringify(out,null,2)+'\n');
 console.log(`Exportadas ${out.companies.length} fichas y ${out.participations.length} participaciones sin contactos ni notas comerciales.`);
}
