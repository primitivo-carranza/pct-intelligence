(function(root){
  'use strict';
  const OBSERVATORY='pct-contractors-de';
  const norm=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const stamp=d=>Date.parse(d?.updatedAt||d?.metadata?.generated_at||'')||0;
  const newerDataset=(a,b)=>stamp(a)>stamp(b)||(stamp(a)===stamp(b)&&Number(a?.revision||0)>=Number(b?.revision||0));
  function validate(data){
    if(!data||data.observatoryId!==OBSERVATORY||data.schemaVersion!==1||!Array.isArray(data.companies)) throw Error('El archivo no corresponde al observatorio de subcontratistas alemanes.');
    const ids=new Set();
    for(const c of data.companies){
      if(!c||typeof c.id!=='string'||typeof c.name!=='string'||!c.id||!c.name.trim()||!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(c.id)) throw Error('Empresa sin identificación válida.');
      if(ids.has(c.id)) throw Error('ID duplicado: '+c.id); ids.add(c.id);
      if(c.count_as_company!==undefined&&typeof c.count_as_company!=='boolean') throw Error('Estado de cómputo incompatible.');
      for(const field of ['verified_on','verified_at']) if(c[field]&&(!/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(c[field])||!Number.isFinite(Date.parse(c[field])))) throw Error('Fecha de revisión incompatible.');
      for(const field of ['contacts','associations','certifications']) {
        if(c[field]!==undefined&&!Array.isArray(c[field])) throw Error('Campo incompatible: '+field);
        for(const row of c[field]||[]){
          if(!row||typeof row!=='object'||Array.isArray(row)) throw Error('Registro incompatible: '+field);
          for(const [key,value] of Object.entries(row)) if(value!==null&&!['string','number','boolean'].includes(typeof value)) throw Error('Valor incompatible: '+field+'.'+key);
        }
      }
    }
    for(const field of ['participations','fair_watchlist']){
      if(data[field]!==undefined&&!Array.isArray(data[field]))throw Error('Campo incompatible: '+field);
      for(const row of data[field]||[]){
        if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Registro incompatible: '+field);
        if(field==='participations'&&!ids.has(row.company_id))throw Error('Expositor sin empresa identificada.');
        for(const k of ['start_date','end_date'])if(row[k]&&(!/^\d{4}-\d{2}-\d{2}$/.test(row[k])||!Number.isFinite(Date.parse(row[k]))))throw Error('Fecha de feria incompatible.');
        if(row.start_date&&row.end_date&&row.end_date<row.start_date)throw Error('Rango de feria incompatible.');
      }
    }
    return data;
  }
  function mergePrivate(previous,incoming){
    validate(incoming);
    const byId=new Map((previous?.companies||[]).map(c=>[c.id,c]));
    for(const c of incoming.companies){
      const old=byId.get(c.id);
      const cd=String(c.verified_at||c.verified_on||''),od=String(old?.verified_at||old?.verified_on||'');
      if(!old||cd>od||(cd===od&&newerDataset(incoming,previous))) byId.set(c.id,{...old,...c});
    }
    const meta=newerDataset(incoming,previous)?{...previous,...incoming}:{...incoming,...previous};
    return {...meta,companies:[...byId.values()]};
  }
  function combine(publicData,privateData){
    const rows=new Map((publicData?.companies||[]).map(c=>[c.id,{...c,contacts:[]}]));
    for(const c of privateData?.companies||[]){
      const p=rows.get(c.id);
      const cd=String(c.verified_at||c.verified_on||''),pd=String(p?.verified_at||p?.verified_on||'');
      const latest=!p||cd>pd||(cd===pd&&newerDataset(privateData,publicData))?c:p;
      rows.set(c.id,{...c,...latest,contacts:c.contacts||[]});
    }
    return [...rows.values()];
  }
  function filter(rows,{q='',land='',discipline='',association='',contact='',showInactive=false}={}){
    return rows.filter(c=>
      (showInactive||c.count_as_company!==false)&&
      (!land||c.land===land)&&(!discipline||c.discipline===discipline)&&
      (!association||(c.associations||[]).some(a=>a.name===association))&&
      (!contact||(contact==='direct'?(c.contacts||[]).some(t=>t.email_type==='Directo publicado'&&t.email):(c.contacts||[]).some(t=>t.email)))&&
      (!q||norm(JSON.stringify(c)).includes(norm(q)))
    );
  }
  function fairPhase(p,today=new Date().toISOString().slice(0,10)){
    if(!/^Próxima confirmada|^Histórica confirmada/.test(p.exhibitor_status||''))return 'pending';
    if(!p.end_date||!/^\d{4}-\d{2}-\d{2}$/.test(p.end_date))return 'pending';
    return p.end_date<today?'historical':'upcoming';
  }
  function fairFilter(participations,{companyIds,phase='upcoming',q='',today}={}){
    return (participations||[]).filter(p=>(!companyIds||companyIds.has(p.company_id))&&(!phase||fairPhase(p,today)===phase)&&(!q||norm(JSON.stringify(p)).includes(norm(q)))).sort((a,b)=>phase==='historical'?String(b.start_date).localeCompare(String(a.start_date)):String(a.start_date).localeCompare(String(b.start_date)));
  }
  const csvCell=value=>{let s=String(value??'');if(/^[\s\u0000-\u001f]*[=+@\-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const csv=rows=>'\ufeff'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
  const api={validate,mergePrivate,combine,filter,fairPhase,fairFilter,csv,norm};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.PCTContractors=api;
})(typeof globalThis==='object'?globalThis:this);
