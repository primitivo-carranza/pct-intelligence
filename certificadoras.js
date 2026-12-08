(() => {
  'use strict';

  const FEED_URL = 'data/certificadoras-feed.json';
  const CACHE_KEY = 'pct-certificadoras-public-v1';
  const CRM_KEY = 'pct-certificadoras-crm-v1';
  const PRIORITIES = ['', 'A+', 'A', 'B'];
  const STATUSES = ['', 'Identificada', 'Por contactar', 'Contactada', 'Reunión', 'Documentación recibida', 'Acuerdo', 'Pausada'];
  const CRM_FIELDS = ['priority', 'status', 'owner', 'nextAction', 'nextDate', 'notes'];
  const CONTACT_FIELDS = ['name', 'role', 'email', 'phone', 'source'];
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
  const text = value => value == null ? '' : typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).filter(Boolean).join('; ') : typeof value === 'object' ? Object.entries(value).map(([key, val]) => key + ': ' + text(val)).join('; ') : String(value);
  const normalized = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const blankRecord = () => ({priority: '', status: '', owner: '', nextAction: '', nextDate: '', notes: '', contacts: []});
  const blankCRM = () => ({schemaVersion: 1, radar: 'pct-certificadoras', organizations: Object.create(null)});
  let feed = null;
  let crm = blankCRM();
  let crmSnapshot = null;
  let crmReadError = '';
  let activeView = 'directory';
  let selectedCRM = '';
  let fetching = false;
  let toastTimer;
  let dirty = false;

  function safeURL(value) {
    if (typeof value !== 'string' || value.length > 3000) return '';
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
    catch (_) { return ''; }
  }
  function link(url, label) {
    const safe = safeURL(url);
    return safe ? '<a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' ↗</a>' : esc(label || 'Fuente pendiente');
  }
  function dateLabel(value) {
    if (!value) return 'Sin fecha';
    const raw = String(value), parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T12:00:00Z' : raw);
    return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleDateString('es-ES', {day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin'});
  }
  function today() { return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Berlin'}).format(new Date()); }
  function toast(message) {
    clearTimeout(toastTimer);
    $('#toast').textContent = message;
    $('#toast').hidden = false;
    toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 6500);
  }
  function sourceFor(id) { return feed?.sources.find(source => source.id === id); }
  function sourceLink(id, label) {
    const source = sourceFor(id);
    return source ? link(source.url, label || source.name) : '<span class="muted">Fuente pendiente</span>';
  }
  function organizationName(id) { return feed?.organizations.find(org => org.id === id)?.name || id; }
  function badge(value, kind = '') { return '<span class="badge ' + esc(kind) + '">' + esc(value) + '</span>'; }
  function statusBadge(value) {
    const label = text(value) || 'Pendiente de verificar';
    return badge(label, /pendiente|parcial|sin comprobar|sin verificar|no verificado/i.test(label) ? 'pending' : '');
  }

  function validateFeed(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1 || !Array.isArray(value.organizations)) throw Error('Formato de radar no compatible');
    const result = {...value};
    for (const key of ['organizations', 'accreditations', 'sources', 'reviews', 'requirements']) {
      if (value[key] !== undefined && !Array.isArray(value[key])) throw Error('Apartado público no válido: ' + key);
      result[key] = value[key] || [];
      if (result[key].length > 10000 || result[key].some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw Error('Registros públicos no válidos: ' + key);
    }
    const ids = new Set();
    for (const org of result.organizations) {
      if (typeof org.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(org.id) || typeof org.name !== 'string' || !org.name.trim() || ids.has(org.id)) throw Error('Identificador o nombre de entidad no válido');
      ids.add(org.id);
    }
    return result;
  }
  function limitedString(value, field, max = 6000) {
    if (value == null) return '';
    if (typeof value !== 'string' || value.length > max) throw Error('Campo privado no válido: ' + field);
    return value.trim();
  }
  function validateContact(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Contacto no válido');
    const result = {};
    for (const field of CONTACT_FIELDS) result[field] = limitedString(value[field], 'contacto.' + field, field === 'source' ? 3000 : 500);
    if (result.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(result.email)) throw Error('Email no válido: ' + result.email);
    if (result.source && !safeURL(result.source)) throw Error('La fuente del contacto debe ser un enlace HTTP o HTTPS');
    return result;
  }
  function validateRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Ficha privada no válida');
    const result = blankRecord();
    for (const field of CRM_FIELDS) result[field] = limitedString(value[field], field, field === 'notes' ? 20000 : 6000);
    if (!PRIORITIES.includes(result.priority)) throw Error('Prioridad no válida: ' + result.priority);
    if (!STATUSES.includes(result.status)) throw Error('Estado comercial no válido: ' + result.status);
    if (result.nextDate && (!/^\d{4}-\d{2}-\d{2}$/.test(result.nextDate) || Number.isNaN(Date.parse(result.nextDate + 'T12:00:00Z')) || new Date(result.nextDate + 'T12:00:00Z').toISOString().slice(0, 10) !== result.nextDate)) throw Error('Fecha de próxima acción no válida');
    if (value.contacts !== undefined && !Array.isArray(value.contacts)) throw Error('La lista de contactos no es válida');
    if ((value.contacts || []).length > 100) throw Error('Máximo de 100 contactos por ficha');
    result.contacts = (value.contacts || []).map(validateContact).filter(contact => CONTACT_FIELDS.some(field => contact[field]));
    return result;
  }
  function validateCRM(value) {
    if (!value || typeof value !== 'object' || value.schemaVersion !== 1 || value.radar !== 'pct-certificadoras' || !value.organizations || typeof value.organizations !== 'object' || Array.isArray(value.organizations)) throw Error('El archivo no es una copia privada compatible de este radar');
    const entries = Object.entries(value.organizations);
    if (entries.length > 2000) throw Error('El archivo supera el límite de 2.000 fichas');
    const result = blankCRM();
    for (const [id, row] of entries) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id)) throw Error('Identificador privado no válido');
      result.organizations[id] = validateRecord(row);
    }
    return result;
  }
  function readCRM() {
    try {
      const saved = localStorage.getItem(CRM_KEY);
      crmSnapshot = saved;
      if (saved) crm = validateCRM(JSON.parse(saved));
    } catch (error) {
      crmReadError = 'No se pudo leer el seguimiento guardado en este navegador. Para protegerlo, se han desactivado las escrituras. Puedes descargar el contenido guardado e importarlo corregido desde otro navegador. ' + error.message;
      $('#storage-status').textContent = crmReadError;
      $('#storage-status').hidden = false;
    }
  }
  function writeCRM(next) {
    if (crmReadError) throw Error('La copia local necesita revisión antes de guardar cambios');
    if (localStorage.getItem(CRM_KEY) !== crmSnapshot) throw Error('Otra pestaña ha cambiado el seguimiento. Conserva tus cambios pendientes y recarga antes de guardar');
    const validated = validateCRM(next);
    const serialized = JSON.stringify({...validated, savedAt: new Date().toISOString()});
    localStorage.setItem(CRM_KEY, serialized);
    crmSnapshot = serialized;
    crm = validated;
  }

  function renderMetrics() {
    if (!feed) return;
    const items = [
      [feed.organizations.length, 'Organismos', 'Entidades en la base de investigación'],
      [feed.organizations.filter(org => org.category === 'ZÜS').length, 'Entidades ZÜS', 'Consultar alcance y fecha de cada ficha'],
      [feed.accreditations.length, 'Entradas de cobertura', 'Incluye evidencias y comprobaciones pendientes'],
      [Object.keys(crm.organizations).length, 'Fichas privadas', 'Seguimiento guardado en este navegador']
    ];
    $('#metrics').innerHTML = items.map(([value, label, detail]) => '<div class="metric"><span class="metric-label">' + esc(label) + '</span><strong class="metric-value">' + value + '</strong><span class="metric-detail">' + esc(detail) + '</span></div>').join('');
  }
  function populateSelect(selector, values, first) {
    const element = $(selector), current = element.value;
    element.innerHTML = '<option value="">' + esc(first) + '</option>' + [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es')).map(value => '<option value="' + esc(value) + '">' + esc(value) + '</option>').join('');
    if ([...element.options].some(option => option.value === current)) element.value = current;
  }
  function populateFilters() {
    populateSelect('#category', feed.organizations.map(org => org.category), 'Todos');
    populateSelect('#scheme', feed.accreditations.map(row => row.scheme), 'Todos');
    populateSelect('#region', feed.organizations.map(org => org.region || org.country), 'Todas');
  }
  function filteredOrganizations() {
    if (!feed) return [];
    const query = normalized($('#search').value), category = $('#category').value, scheme = $('#scheme').value, region = $('#region').value;
    return feed.organizations.filter(org => {
      const scopes = feed.accreditations.filter(row => row.organizationId === org.id);
      return (!category || org.category === category) && (!region || (org.region || org.country) === region) && (!scheme || scopes.some(row => row.scheme === scheme)) && (!query || normalized(JSON.stringify(org) + JSON.stringify(scopes)).includes(query));
    }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  function panelHeading(title, subtitle, count) {
    return '<div class="panel-heading"><div><h2>' + esc(title) + '</h2><p>' + esc(subtitle) + '</p></div>' + (count === undefined ? '' : '<span class="count-pill">' + esc(count) + '</span>') + '</div>';
  }
  function renderDirectory() {
    const rows = filteredOrganizations();
    $('#view').innerHTML = panelHeading('Organismos de inspección y certificación', 'Explora por entidad jurídica y revisa sus alcances antes de preparar una colaboración.', rows.length + ' de ' + feed.organizations.length) +
      (rows.length ? '<div class="table-scroll"><table><thead><tr><th>Entidad</th><th>Sede</th><th>Especialidades</th><th>Evidencia</th><th><span class="visually-hidden">Ficha</span></th></tr></thead><tbody>' + rows.map(org => '<tr><td class="entity-cell"><span class="entity-name">' + esc(org.name) + '</span>' + badge(org.category || 'Complementaria', org.category === 'ZÜS' ? 'zues' : '') + '<span class="cell-sub">' + esc(org.legalName || org.name) + '</span></td><td>' + esc(org.city || 'Por confirmar') + '<span class="cell-sub">' + esc([org.region, org.country].filter(Boolean).join(' · ')) + '</span></td><td class="specialty">' + esc(text(org.specialties) || 'Por documentar') + '<span class="cell-sub">' + esc(text(org.sectors)) + '</span></td><td class="evidence-cell">' + statusBadge(org.evidenceStatus) + '<span class="cell-sub">Comprobación: ' + esc(dateLabel(org.verifiedAt)) + '</span></td><td><button class="small" data-detail="' + esc(org.id) + '">Ver ficha</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">No hay entidades que coincidan con los filtros.<br>Prueba otra especialidad o limpia los filtros.</div>');
  }
  function renderAccreditations() {
    const visible = new Set(filteredOrganizations().map(org => org.id)), scheme = $('#scheme').value;
    const rows = feed.accreditations.filter(row => visible.has(row.organizationId) && (!scheme || row.scheme === scheme));
    $('#view').innerHTML = panelHeading('Alcances y autorizaciones', 'Una acreditación, una notificación y una autorización ZÜS tienen funciones distintas.', rows.length + ' entradas') +
      '<div class="notice">El estado se refiere a la evidencia consultada. Un alcance no confirma por sí solo todos los requisitos de una planta, la vigencia actual ni la habilitación en cada Land.</div>' +
      (rows.length ? '<div class="table-scroll"><table><thead><tr><th>Entidad / esquema</th><th>Alcance / titular</th><th>Estado / territorio</th><th>Fechas documentales</th><th>Evidencia</th></tr></thead><tbody>' + rows.map(row => '<tr><td class="entity-cell"><span class="entity-name">' + esc(organizationName(row.organizationId)) + '</span>' + esc(row.scheme) + '</td><td class="specialty">' + esc(text(row.scope)) + '<span class="cell-sub">Titular: ' + esc(text(row.holder) || 'Por confirmar') + '</span><span class="cell-sub">Número: ' + esc(text(row.number) || 'No documentado') + '</span><span class="cell-sub">' + esc(text(row.notes)) + '</span></td><td class="evidence-cell">' + statusBadge(row.status) + '<span class="cell-sub">' + esc(text(row.territory) || 'Territorio por confirmar') + '</span></td><td>Documento: ' + esc(dateLabel(row.evidenceDate)) + '<span class="cell-sub">Consulta: ' + esc(dateLabel(row.verifiedAt)) + '</span>' + (row.validFrom ? '<span class="cell-sub">Efecto desde: ' + esc(dateLabel(row.validFrom)) + '</span>' : '') + '<span class="cell-sub">Vigencia hasta: ' + esc(row.validUntil ? dateLabel(row.validUntil) : 'no verificada') + '</span></td><td>' + sourceLink(row.sourceId, 'Consultar fuente') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">No hay alcances para esta selección.</div>');
  }
  function renderRequirements() {
    $('#view').innerHTML = panelHeading('Plan de cobertura de una oferta', 'Delimitar la gestión de calidad de PCT y la intervención del organismo competente.', feed.requirements.length + ' ámbitos') +
      '<div class="notice">La selección final depende del tipo de instalación y del contrato. El organismo conserva su independencia y emite únicamente los documentos que corresponden a su competencia.</div>' +
      (feed.requirements.length ? '<div class="requirement-grid">' + feed.requirements.map(row => '<article class="requirement-card"><h3>' + esc(row.name) + '</h3><p>' + esc(text(row.application)) + '</p><dl><dt>Función de PCT</dt><dd>' + esc(text(row.pctRole)) + '</dd><dt>Función del socio competente</dt><dd>' + esc(text(row.partnerRole)) + '</dd><dt>Evidencia a reunir</dt><dd>' + esc(text(row.evidence)) + '</dd></dl><p>' + statusBadge(row.status) + '</p><p>' + sourceLink(row.sourceId, 'Referencia') + '</p></article>').join('') + '</div>' : '<div class="empty">Plan de cobertura pendiente de documentar.</div>');
  }
  function renderSources() {
    const policy = feed.reviewPolicy || feed.metadata?.reviewPolicy || 'Revisión mensual sugerida de fuentes, alcances y entidades.';
    const next = feed.nextReviewSuggested || feed.metadata?.nextReviewSuggested;
    $('#view').innerHTML = '<div class="plain-content"><h2>Fuentes y revisión</h2><p class="muted">Las fechas de los documentos se conservan junto a la fecha de consulta. Una consulta reciente no renueva la vigencia del documento.</p><div class="notice"><strong>Seguimiento del radar.</strong> ' + esc(text(policy)) + (next ? '<br>Próxima revisión sugerida: ' + esc(dateLabel(next)) + '.' : '') + '<br>Esta página no ejecuta búsquedas ni envía correos automáticamente. El botón Actualizar datos vuelve a cargar la edición publicada.</div><h3>Historial de investigación</h3><div class="review-list">' + (feed.reviews.length ? [...feed.reviews].sort((a,b) => text(b.date).localeCompare(text(a.date))).map(row => '<article class="review-item"><span class="review-date">' + esc(dateLabel(row.date)) + '</span><h3>' + esc(row.title || 'Revisión del radar') + '</h3><p>' + esc(text(row.summary)) + '</p>' + (row.changes ? '<p><strong>Cambios:</strong> ' + esc(text(row.changes)) + '</p>' : '') + (row.pending ? '<p><strong>Pendiente:</strong> ' + esc(text(row.pending)) + '</p>' : '') + '</article>').join('') : '<p class="muted">No hay revisiones registradas.</p>') + '</div><h3>Registro de fuentes (' + feed.sources.length + ')</h3><div class="source-grid">' + feed.sources.map(source => '<article class="source-card">' + link(source.url, source.name || source.id) + '<p>' + esc(source.kind || 'Fuente de investigación') + '</p><p>Documento: ' + esc(dateLabel(source.date)) + ' · Consulta: ' + esc(dateLabel(source.checkedAt)) + '</p></article>').join('') + '</div></div>';
  }
  function options(values, selected, emptyLabel) {
    return values.map(value => '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(value || emptyLabel) + '</option>').join('');
  }
  function renderCRM() {
    const rows = feed.organizations.map(org => ({org, record: crm.organizations[org.id] || blankRecord()})).sort((a, b) => {
      const order = value => ({'A+': 0, 'A': 1, 'B': 2}[value] ?? 3);
      return order(a.record.priority) - order(b.record.priority) || a.org.name.localeCompare(b.org.name, 'es');
    });
    const orphaned = Object.keys(crm.organizations).filter(id => !feed.organizations.some(org => org.id === id)).length;
    $('#view').innerHTML = panelHeading('Seguimiento de colaboración', 'Prioridades, contactos y próximas acciones guardados en este navegador.', 'Privado · local') +
      '<div class="notice">Los datos que introduzcas aquí permanecen en este navegador; no se envían a GitHub ni a un servidor. Exporta una copia para conservarlos y llevarlos a otro dispositivo. ' + (orphaned ? esc(orphaned + ' fichas importadas no coinciden con la edición pública actual y se conservan en la copia exportada. ') : '') + 'La prioridad expresa tu evaluación comercial, no una calificación oficial.</div>' +
      '<div class="crm-tools"><label class="file-label">Importar contactos / seguimiento<input id="import-private" class="file-input" type="file" accept=".json,application/json"' + (crmReadError ? ' disabled' : '') + '></label><button id="export-private">Exportar copia privada</button>' + (crmReadError ? '<button id="export-raw">Recuperar copia guardada</button>' : '') + '</div><p id="private-status" class="private-status" role="status"></p>' +
      '<div class="table-scroll"><table><thead><tr><th>Entidad</th><th>Prioridad / estado</th><th>Próxima acción</th><th>Fecha / responsable</th><th>Contactos</th><th><span class="visually-hidden">Editar</span></th></tr></thead><tbody>' + rows.map(({org, record}) => '<tr><td class="entity-cell"><span class="entity-name">' + esc(org.name) + '</span><span class="cell-sub">' + esc(org.city || '') + '</span></td><td>' + badge(record.priority || 'Sin priorizar', 'private') + '<span class="cell-sub">' + esc(record.status || 'Identificada') + '</span></td><td class="specialty">' + esc(record.nextAction || 'Sin acción registrada') + '</td><td><span' + (record.nextDate && record.nextDate < today() ? ' class="danger"' : '') + '>' + esc(record.nextDate ? dateLabel(record.nextDate) : 'Sin fecha') + '</span><span class="cell-sub">' + esc(record.owner) + '</span></td><td>' + record.contacts.length + '</td><td><button class="small crm-edit" data-edit-crm="' + esc(org.id) + '">Editar ficha</button></td></tr>').join('') + '</tbody></table></div><div id="crm-editor"></div>';
    $('#import-private').addEventListener('change', importPrivate);
    $('#export-private').addEventListener('click', exportPrivate);
    $('#export-raw')?.addEventListener('click', () => {
      try { download(localStorage.getItem(CRM_KEY) || '{}', 'PCT_certificadoras_copia_local_original.json', 'application/json'); }
      catch (error) { toast(error.message); }
    });
    if (selectedCRM) renderCRMEditor(selectedCRM);
  }
  function contactFields(contact, index) {
    return '<div class="contact-row" data-contact-row><div class="contact-controls"><strong>Contacto ' + (index + 1) + '</strong><button type="button" class="small quiet" data-remove-contact>Retirar de la ficha</button></div>' +
      [['name', 'Nombre', 'text'], ['role', 'Cargo / área', 'text'], ['email', 'Email publicado', 'email'], ['phone', 'Teléfono', 'tel'], ['source', 'Fuente del contacto (URL)', 'url']].map(([key, label, type]) => '<div' + (key === 'source' ? ' class="full-width"' : '') + '><label for="contact-' + index + '-' + key + '">' + label + '</label><input id="contact-' + index + '-' + key + '" data-contact-field="' + key + '" type="' + type + '" value="' + esc(contact[key] || '') + '" maxlength="' + (key === 'source' ? '3000' : '500') + '"></div>').join('') + '</div>';
  }
  function renderCRMEditor(id) {
    const org = feed.organizations.find(item => item.id === id);
    if (!org) { selectedCRM = ''; return; }
    selectedCRM = id;
    const record = crm.organizations[id] || blankRecord();
    $('#crm-editor').innerHTML = '<section class="crm-form-wrap" aria-labelledby="crm-edit-title"><div class="form-title"><h3 id="crm-edit-title">' + esc(org.name) + '</h3><button type="button" id="close-crm" class="quiet">Cerrar</button></div><form id="crm-form"><div class="form-grid"><div><label for="crm-priority">Prioridad PCT</label><select name="priority" id="crm-priority">' + options(PRIORITIES, record.priority, 'Sin priorizar') + '</select></div><div><label for="crm-status">Estado de la relación</label><select name="status" id="crm-status">' + options(STATUSES, record.status, 'Identificada (sin seguimiento)') + '</select></div><div><label for="crm-owner">Responsable de seguimiento</label><input id="crm-owner" name="owner" value="' + esc(record.owner) + '" maxlength="6000"></div><div><label for="crm-date">Próxima fecha</label><input id="crm-date" name="nextDate" type="date" value="' + esc(record.nextDate) + '"></div><div class="full-width"><label for="crm-action">Próxima acción</label><input id="crm-action" name="nextAction" value="' + esc(record.nextAction) + '" maxlength="6000"></div><div class="full-width"><label for="crm-notes">Notas privadas de colaboración</label><textarea id="crm-notes" name="notes" maxlength="20000">' + esc(record.notes) + '</textarea></div></div><h3 style="margin-top:24px">Contactos</h3><p class="secondary-text">Conserva la fuente del dato y actualiza el cargo antes de contactar.</p><div id="contact-rows">' + record.contacts.map(contactFields).join('') + '</div><button id="add-contact" type="button">Añadir contacto</button><div class="form-foot"><button type="submit" class="primary"' + (crmReadError ? ' disabled' : '') + '>Guardar ficha privada</button><span id="save-status" role="status">Los cambios se guardan al pulsar el botón.</span></div></form></section>';
    dirty = false;
    $('#crm-form').addEventListener('input', () => { dirty = true; $('#save-status').textContent = 'Cambios pendientes de guardar.'; });
    $('#close-crm').addEventListener('click', () => { if (!allowDiscard()) return; selectedCRM = ''; $('#crm-editor').innerHTML = ''; });
    $('#add-contact').addEventListener('click', () => {
      const count = $('#contact-rows').querySelectorAll('[data-contact-row]').length;
      if (count >= 100) { toast('Máximo de 100 contactos por ficha.'); return; }
      const index = Number($('#contact-rows').dataset.nextIndex || record.contacts.length);
      $('#contact-rows').insertAdjacentHTML('beforeend', contactFields({}, index));
      $('#contact-rows').dataset.nextIndex = String(index + 1);
      dirty = true;
      $('#save-status').textContent = 'Cambios pendientes de guardar.';
    });
    $('#contact-rows').addEventListener('click', event => {
      if (event.target.closest('[data-remove-contact]')) {
        event.target.closest('[data-contact-row]').remove(); dirty = true;
        $('#save-status').textContent = 'Cambios pendientes de guardar.';
      }
    });
    $('#crm-form').addEventListener('submit', event => {
      event.preventDefault();
      try {
        const values = Object.fromEntries(new FormData(event.currentTarget));
        values.contacts = [...$('#contact-rows').querySelectorAll('[data-contact-row]')].map(row => Object.fromEntries([...row.querySelectorAll('[data-contact-field]')].map(input => [input.dataset.contactField, input.value])));
        const record = validateRecord(values), next = validateCRM(crm);
        next.organizations[id] = record;
        writeCRM(next); dirty = false; renderMetrics();
        renderCRM(); $('#save-status').textContent = 'Ficha guardada en este navegador.';
        toast('Seguimiento privado guardado.');
      } catch (error) { $('#save-status').textContent = 'No se pudo guardar: ' + error.message; }
    });
  }
  function allowDiscard() {
    if (!dirty) return true;
    if (!window.confirm('Hay cambios sin guardar en la ficha. ¿Continuar sin guardarlos?')) return false;
    dirty = false; return true;
  }

  function render() {
    $('#filters').hidden = !['directory', 'accreditations'].includes(activeView);
    document.querySelectorAll('[data-view]').forEach(button => {
      const active = button.dataset.view === activeView;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    if (!feed) return;
    $('#view').setAttribute('aria-busy', 'false');
    ({directory: renderDirectory, accreditations: renderAccreditations, requirements: renderRequirements, sources: renderSources, crm: renderCRM}[activeView])();
  }
  function openDetail(id) {
    const org = feed.organizations.find(item => item.id === id);
    if (!org) return;
    const scopes = feed.accreditations.filter(row => row.organizationId === id);
    const sources = [...new Set([...(Array.isArray(org.sourceIds) ? org.sourceIds : []), ...scopes.map(row => row.sourceId)].filter(Boolean))];
    $('#detail').innerHTML = '<div class="detail-content"><h2 id="detail-title">' + esc(org.name) + '</h2><p class="muted">' + esc(org.legalName || org.name) + '</p><div class="actions">' + badge(org.category || 'Complementaria', org.category === 'ZÜS' ? 'zues' : '') + statusBadge(org.evidenceStatus) + '</div><div class="detail-meta"><div><span>Sede</span><strong>' + esc([org.city, org.region, org.country].filter(Boolean).join(' · ') || 'Por confirmar') + '</strong></div><div><span>Consulta de fuentes</span><strong>' + esc(dateLabel(org.verifiedAt)) + '</strong></div><div><span>Fecha de evidencia</span><strong>' + esc(dateLabel(org.evidenceDate)) + '</strong></div></div><p><strong>Especialidades:</strong> ' + esc(text(org.specialties) || 'Por documentar') + '</p><p><strong>Sectores:</strong> ' + esc(text(org.sectors) || 'Por documentar') + '</p><p><strong>Cobertura:</strong> ' + esc(text(org.coverageSummary) || 'Consultar cada alcance') + '</p><div class="actions">' + link(org.website, 'Web corporativa') + (org.contactUrl ? ' · ' + link(org.contactUrl, 'Página de contacto') : '') + '</div>' + (org.limitations ? '<div class="notice warning"><strong>Alcance pendiente de confirmar.</strong> ' + esc(text(org.limitations)) + '</div>' : '') + '<h3>Alcances y comprobaciones (' + scopes.length + ')</h3>' + (scopes.length ? scopes.map(row => '<article class="scope-card"><div class="scope-heading"><strong>' + esc(row.scheme) + '</strong>' + statusBadge(row.status) + '</div><p>' + esc(text(row.scope)) + '</p><p class="meta-line">Titular: ' + esc(text(row.holder) || 'Por confirmar') + ' · Número: ' + esc(text(row.number) || 'No documentado') + '</p><p class="meta-line">Territorio: ' + esc(text(row.territory) || 'Por confirmar') + '</p><p class="meta-line">Documento: ' + esc(dateLabel(row.evidenceDate)) + ' · Consulta: ' + esc(dateLabel(row.verifiedAt)) + (row.validFrom ? ' · Efecto desde: ' + esc(dateLabel(row.validFrom)) : '') + ' · Vigencia hasta: ' + esc(row.validUntil ? dateLabel(row.validUntil) : 'no verificada') + '</p>' + (row.notes ? '<p class="muted">' + esc(text(row.notes)) + '</p>' : '') + '<p>' + sourceLink(row.sourceId, 'Ver evidencia') + '</p></article>').join('') : '<p class="muted">No se ha incorporado un alcance concreto. Revisar la evidencia antes de ofrecer certificación reglamentaria.</p>') + '<h3>Fuentes</h3><ul class="detail-sources">' + sources.map(sourceId => '<li>' + sourceLink(sourceId) + '</li>').join('') + '</ul><button class="primary" data-detail-crm="' + esc(id) + '">Preparar seguimiento privado</button></div>';
    $('#company-dialog').showModal();
  }
  function download(content, name, mime) {
    const url = URL.createObjectURL(new Blob([content], {type: mime}));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function csvCell(value) {
    let result = text(value);
    if (/^[=+@\-\t\r]/.test(result)) result = "'" + result;
    return '"' + result.replace(/"/g, '""') + '"';
  }
  function exportPublic() {
    if (!feed) return;
    const rows = filteredOrganizations();
    const fields = [['id','ID'],['name','Entidad'],['legalName','Entidad jurídica'],['group','Grupo'],['country','País'],['city','Ciudad'],['region','Región'],['website','Web'],['contactUrl','Página de contacto'],['category','Categoría'],['specialties','Especialidades'],['sectors','Sectores'],['coverageSummary','Cobertura'],['evidenceStatus','Estado de evidencia'],['evidenceDate','Fecha de evidencia'],['verifiedAt','Fecha de consulta'],['limitations','Límites']];
    const lines = [fields.map(field => csvCell(field[1])).concat(csvCell('Alcances registrados'), csvCell('Fuentes')).join(';')];
    for (const org of rows) {
      const scopes = feed.accreditations.filter(row => row.organizationId === org.id).map(row => row.scheme + ': ' + text(row.scope) + ' [' + text(row.status) + ']');
      const sourceIds = Array.isArray(org.sourceIds) ? org.sourceIds : [];
      lines.push(fields.map(([field]) => csvCell(org[field])).concat(csvCell(scopes.join(' | ')), csvCell(sourceIds.map(id => sourceFor(id)?.url).filter(Boolean).join(' | '))).join(';'));
    }
    download('\uFEFF' + lines.join('\r\n'), 'PCT_radar_certificadoras_publico_' + today() + '.csv', 'text/csv;charset=utf-8');
    toast(rows.length + ' entidades exportadas. El CSV público no incluye el seguimiento privado.');
  }
  function exportPrivate() {
    if (crmReadError) { toast('Usa Recuperar copia guardada para descargar el contenido que necesita revisión.'); return; }
    if (dirty) { toast('Guarda primero los cambios de la ficha para incluirlos en la copia privada.'); return; }
    download(JSON.stringify({...crm, exportedAt: new Date().toISOString()}, null, 2), 'PCT_certificadoras_seguimiento_privado_' + today() + '.json', 'application/json');
    toast('Copia privada exportada. Contiene las notas y contactos de este navegador.');
  }
  function sameContact(a, b) {
    if (a.email && b.email) return a.email.toLowerCase() === b.email.toLowerCase();
    if (a.name || b.name) return Boolean(a.name && b.name && normalized(a.name) === normalized(b.name) && normalized(a.role) === normalized(b.role));
    if (!a.role || !b.role || normalized(a.role) !== normalized(b.role)) return false;
    const sameSource = a.source && b.source && safeURL(a.source) === safeURL(b.source);
    const samePhone = a.phone && b.phone && a.phone.replace(/[^\d+]/g, '') === b.phone.replace(/[^\d+]/g, '');
    return Boolean(sameSource || samePhone);
  }
  async function importPrivate(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!allowDiscard()) { event.target.value = ''; return; }
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('El archivo supera 5 MB');
      const incoming = validateCRM(JSON.parse(await file.text())), next = validateCRM(crm);
      const stats = {added: 0, updated: 0, contacts: 0, preserved: 0};
      for (const [id, record] of Object.entries(incoming.organizations)) {
        if (!own(next.organizations, id)) {
          next.organizations[id] = record; stats.added++; stats.contacts += record.contacts.length; continue;
        }
        const current = next.organizations[id]; let changed = false;
        for (const field of CRM_FIELDS) {
          if (!current[field] && record[field]) { current[field] = record[field]; changed = true; }
          else if (current[field] && record[field] && current[field] !== record[field]) stats.preserved++;
        }
        for (const contact of record.contacts) {
          const found = current.contacts.find(item => sameContact(item, contact));
          if (!found) { current.contacts.push(contact); stats.contacts++; changed = true; }
          else for (const field of CONTACT_FIELDS) {
            if (!found[field] && contact[field]) { found[field] = contact[field]; changed = true; }
            else if (found[field] && contact[field] && found[field] !== contact[field]) stats.preserved++;
          }
        }
        if (changed) stats.updated++;
      }
      if (crmReadError) throw Error('La copia existente requiere revisión antes de importar');
      // The backup and the merge both stay on this device. A failed write never replaces in-memory state.
      localStorage.setItem(CRM_KEY + '-before-import', JSON.stringify(crm));
      writeCRM(next); renderMetrics(); renderCRM();
      const message = 'Importación guardada: ' + stats.added + ' fichas nuevas, ' + stats.updated + ' completadas y ' + stats.contacts + ' contactos añadidos. ' + stats.preserved + ' campos existentes conservados.';
      $('#private-status').textContent = message; toast(message);
    } catch (error) { $('#private-status').textContent = 'No se importó el archivo: ' + error.message; }
    finally { const input = $('#import-private'); if (input) input.value = ''; }
  }

  async function loadFeed() {
    if (fetching || !allowDiscard()) return;
    fetching = true; $('#refresh').disabled = true;
    $('#load-status').textContent = 'Consultando la edición publicada…';
    $('#load-status').classList.remove('error');
    try {
      const response = await fetch(FEED_URL + '?t=' + Date.now(), {cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000)});
      if (!response.ok) throw Error('HTTP ' + response.status);
      const current = validateFeed(await response.json());
      feed = current;
      let cacheNote = '';
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(current)); } catch (_) { cacheNote = ' No se pudo guardar una copia pública para consulta sin conexión.'; }
      $('#load-status').textContent = 'Edición pública cargada: ' + dateLabel(feed.generatedAt) + '. Las notas privadas permanecen en este navegador.' + cacheNote;
    } catch (error) {
      if (!feed) {
        try { const cached = localStorage.getItem(CACHE_KEY); if (cached) feed = validateFeed(JSON.parse(cached)); } catch (_) { /* A bad cache must not hide the live load error. */ }
      }
      $('#load-status').classList.add('error');
      $('#load-status').textContent = 'No se pudo actualizar: ' + error.message + (feed ? '. Se muestra la última copia disponible, de ' + dateLabel(feed.generatedAt) + '.' : '. Vuelve a intentarlo más tarde.');
      if (!feed) $('#view').innerHTML = '<div class="empty">La base no está disponible todavía.<br>Puedes volver a intentarlo con Actualizar datos.</div>';
    } finally {
      fetching = false; $('#refresh').disabled = false; $('#view').setAttribute('aria-busy', 'false');
      if (feed) {
        $('#edition').textContent = dateLabel(feed.generatedAt);
        $('#coverage').textContent = text(feed.coverage);
        $('#export-public').disabled = false;
        populateFilters(); renderMetrics(); render();
      } else $('#edition').textContent = 'Edición no disponible';
    }
  }

  readCRM();
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    if (activeView === button.dataset.view || !allowDiscard()) return;
    activeView = button.dataset.view; render();
  }));
  for (const selector of ['#search', '#category', '#scheme', '#region']) $(selector).addEventListener(selector === '#search' ? 'input' : 'change', render);
  $('#reset-filters').addEventListener('click', () => { for (const selector of ['#search', '#category', '#scheme', '#region']) $(selector).value = ''; render(); });
  $('#refresh').addEventListener('click', loadFeed);
  $('#export-public').addEventListener('click', exportPublic);
  $('#close-dialog').addEventListener('click', () => $('#company-dialog').close());
  $('#company-dialog').addEventListener('click', event => {
    if (event.target === $('#company-dialog')) $('#company-dialog').close();
    const crmButton = event.target.closest('[data-detail-crm]');
    if (crmButton) { $('#company-dialog').close(); activeView = 'crm'; selectedCRM = crmButton.dataset.detailCrm; render(); $('#crm-editor').scrollIntoView({behavior: 'smooth', block: 'start'}); }
  });
  $('#view').addEventListener('click', event => {
    const detail = event.target.closest('[data-detail]');
    if (detail) openDetail(detail.dataset.detail);
    const edit = event.target.closest('[data-edit-crm]');
    if (edit && allowDiscard()) { renderCRMEditor(edit.dataset.editCrm); $('#crm-editor').scrollIntoView({behavior: 'smooth', block: 'start'}); $('#crm-priority').focus({preventScroll: true}); }
  });
  window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('storage', event => {
    if (event.key === CRM_KEY) toast('El seguimiento cambió en otra pestaña. Exporta los cambios pendientes y recarga para trabajar con la última copia.');
  });
  loadFeed();
})();
