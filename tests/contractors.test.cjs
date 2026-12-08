'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('../contractors-core.js');

const root = path.resolve(__dirname, '..');
const UI = fs.readFileSync(path.join(root, 'contractors.js'), 'utf8');
const HTML = fs.readFileSync(path.join(root, 'contractors.html'), 'utf8');
const KEY = 'pct-contractors-de-private-v1';
const NOTES = 'pct-contractors-de-notes-v1';
const CACHE = 'pct-contractors-de-public-v1';
const clone = value => JSON.parse(JSON.stringify(value));
const row = (id = 'DE-001', extra = {}) => ({
  id, name: 'Empresa de prueba', city: 'Hamburg', land: 'Hamburg',
  discipline: 'Civil', verified_on: '2026-12-08', count_as_company: true,
  contacts: [], associations: [], certifications: [], ...extra
});
const pack = (companies, updatedAt = '2026-12-08T10:00:00+01:00') => ({
  observatoryId: 'pct-contractors-de', schemaVersion: 1, updatedAt,
  companies, sources: [], updates: [], coverage: []
});
const contact = (email = 'persona@example.org') => ({
  name: 'Persona de prueba', role: 'Director técnico', email,
  email_type: 'Directo publicado', phone: '+49 40 123456',
  source: 'https://example.org/contact', verified_on: '2026-12-08'
});
const cases = [];
function test(name, fn) { cases.push({ name, fn }); }

// Small DOM double for the UI's real event handlers. No browser dependencies.
async function openUI({ publicData = pack([]), privateData, notes = {}, other = {} } = {}) {
  const memory = new Map(Object.entries(other));
  if (privateData) memory.set(KEY, JSON.stringify(privateData));
  memory.set(NOTES, JSON.stringify(notes));
  const elements = new Map();
  const downloads = [];
  const requests = [];
  const blobs = new Map();
  function element(id = '') {
    return {
      id, value: '', checked: false, hidden: false, style: {}, dataset: {},
      classList: { toggle() {} }, innerHTML: '', textContent: '',
      addEventListener(event, fn) { this['on' + event] = fn; },
      showModal() { this.open = true; }, close() { this.open = false; },
      click() {
        if (this.download) downloads.push({ name: this.download, blob: blobs.get(this.href) });
        else if (this.onclick) this.onclick({ target: this });
      }
    };
  }
  const get = id => {
    if (!elements.has(id)) elements.set(id, element(id));
    return elements.get(id);
  };
  const tabs = ['companies', 'contacts', 'associations', 'coverage', 'changes', 'data']
    .map(name => ({ ...element(), dataset: { tab: name } }));
  const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  let detailButtons = [];
  const document = {
    getElementById: get,
    createElement: () => element(),
    querySelector(selector) {
      if (selector === '[data-open-data]' && get('content').innerHTML.includes('data-open-data')) return get('openData');
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-tab]') return tabs;
      if (selector === '[data-detail]') {
        detailButtons = [...get('content').innerHTML.matchAll(/data-detail="([^"]*)"/g)]
          .map(match => ({ ...element(), dataset: { detail: decode(match[1]) } }));
        return detailButtons;
      }
      return [];
    }
  };
  class TestURL extends URL {
    static createObjectURL(blob) { const id = 'blob:unit-test-' + blobs.size; blobs.set(id, blob); return id; }
    static revokeObjectURL() {}
  }
  class TestBlob { constructor(parts, options) { this.parts = parts; this.type = options.type; } }
  const context = {
    document, PCTContractors: core, URL: TestURL, Blob: TestBlob, console,
    localStorage: {
      getItem: key => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, String(value))
    },
    setTimeout() {},
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => clone(publicData) };
    }
  };
  vm.runInNewContext(UI, context, { filename: 'contractors.js' });
  await new Promise(resolve => setImmediate(resolve));
  return {
    get, memory, downloads, requests,
    tab: name => tabs.find(t => t.dataset.tab === name).onclick(),
    detail: id => {
      const button = detailButtons.find(b => b.dataset.detail === id);
      assert.ok(button, 'Missing detail button ' + id); button.onclick();
    },
    import: async data => {
      tabs.find(t => t.dataset.tab === 'data').onclick();
      await get('privateImport').onchange({ target: { files: [{ text: async () => JSON.stringify(data) }] } });
    }
  };
}

test('validation accepts the observatory envelope and stable IDs', () => {
  const input = pack([row()]); assert.equal(core.validate(input), input);
});
test('validation rejects a foreign schema or observatory', () => {
  assert.throws(() => core.validate({ ...pack([]), observatoryId: 'other' }));
  assert.throws(() => core.validate({ ...pack([]), schemaVersion: 2 }));
});
test('validation rejects duplicate company IDs', () => assert.throws(() => core.validate(pack([row(), row()]))));
test('validation rejects empty and whitespace-only company IDs', () => {
  assert.throws(() => core.validate(pack([row('')])));
  assert.throws(() => core.validate(pack([row('   ')])));
});
test('validation rejects arrays in the wrong shape', () => {
  for (const field of ['contacts', 'associations', 'certifications'])
    assert.throws(() => core.validate(pack([row('DE-001', { [field]: 'wrong' })])));
});
test('validation rejects null nested contact records before rendering', () =>
  assert.throws(() => core.validate(pack([row('DE-001', { contacts: [null] })]))));
test('validation rejects null nested association records before rendering', () =>
  assert.throws(() => core.validate(pack([row('DE-001', { associations: [null] })]))));
test('validation rejects null nested certification records before rendering', () =>
  assert.throws(() => core.validate(pack([row('DE-001', { certifications: [null] })]))));
test('validation rejects invalid dates that would dominate chronological merging', () =>
  assert.throws(() => core.validate(pack([row('DE-001', { verified_on: 'zzzz-not-a-date' })]))));
test('validation rejects string false in count_as_company', () =>
  assert.throws(() => core.validate(pack([row('DE-001', { count_as_company: 'false' })]))));

test('private imports are idempotent and do not duplicate contacts or companies', () => {
  const incoming = pack([row('DE-001', { contacts: [contact()] })]);
  const once = core.mergePrivate(null, incoming);
  const twice = core.mergePrivate(once, incoming);
  assert.deepEqual(twice, once); assert.equal(twice.companies.length, 1);
  assert.equal(twice.companies[0].contacts.length, 1);
});
test('private imports add new companies and preserve existing companies absent from an update', () => {
  const previous = pack([row('DE-001', { contacts: [contact()] })]);
  const incoming = pack([row('DE-002')]);
  const result = core.mergePrivate(previous, incoming);
  assert.deepEqual(result.companies.map(c => c.id).sort(), ['DE-001', 'DE-002']);
  assert.equal(result.companies.find(c => c.id === 'DE-001').contacts[0].email, 'persona@example.org');
});
test('older private record does not replace a more recently verified record', () => {
  const previous = pack([row('DE-001', { contacts: [contact('new@example.org')] })]);
  const incoming = pack([row('DE-001', { verified_on: '2026-11-08', contacts: [contact('old@example.org')] })], '2026-11-08T10:00:00+01:00');
  assert.equal(core.mergePrivate(previous, incoming).companies[0].contacts[0].email, 'new@example.org');
});
test('older private import on the same verification day does not replace newer contacts', () => {
  const previous = pack([row('DE-001', { contacts: [contact('new@example.org')] })], '2026-12-08T18:00:00+01:00');
  const incoming = pack([row('DE-001', { contacts: [contact('old@example.org')] })], '2026-12-08T08:00:00+01:00');
  assert.equal(core.mergePrivate(previous, incoming).companies[0].contacts[0].email, 'new@example.org');
});
test('older private import does not roll back displayed edition metadata', () => {
  const previous = pack([row()], '2026-12-08T18:00:00+01:00');
  const incoming = pack([row('DE-001', { verified_on: '2026-11-08' })], '2026-11-08T08:00:00+01:00');
  assert.equal(core.mergePrivate(previous, incoming).updatedAt, previous.updatedAt);
});
test('new public company profile updates independently of older private contacts', () => {
  const publicData = pack([row('DE-001', { name: 'Nombre público reciente', verified_on: '2027-01-08', contacts: [] })]);
  const privateData = pack([row('DE-001', { name: 'Nombre anterior', contacts: [contact()] })]);
  const result = core.combine(publicData, privateData);
  assert.equal(result[0].name, 'Nombre público reciente');
  assert.deepEqual(result[0].contacts, privateData.companies[0].contacts);
});
test('newer public correction on the same day updates alias status without losing private contacts', () => {
  const publicData = pack([row('DE-001', { name: 'Alias corregido', count_as_company: false })], '2026-12-08T18:00:00+01:00');
  const privateData = pack([row('DE-001', { name: 'Ficha anterior', contacts: [contact()] })], '2026-12-08T08:00:00+01:00');
  const result = core.combine(publicData, privateData);
  assert.equal(result[0].name, 'Alias corregido');
  assert.equal(result[0].count_as_company, false);
  assert.deepEqual(result[0].contacts, privateData.companies[0].contacts);
});
test('combine preserves private-only companies and never mutates its inputs', () => {
  const publicData = pack([row()]);
  const privateData = pack([row('DE-002', { contacts: [contact()] })]);
  const before = JSON.stringify([publicData, privateData]);
  assert.equal(core.combine(publicData, privateData).length, 2);
  assert.equal(JSON.stringify([publicData, privateData]), before);
});
test('public feed contacts cannot enter the UI as public contact data', () => {
  const publicData = pack([row('DE-001', { contacts: [contact()] })]);
  assert.deepEqual(core.combine(publicData, null)[0].contacts, []);
});
test('inactive and alias rows are excluded by default and included on request', () => {
  const rows = [row('DE-001'), row('DE-ALIAS', { count_as_company: false })];
  assert.equal(core.filter(rows).length, 1);
  assert.equal(core.filter(rows, { showInactive: true }).length, 2);
});
test('search normalizes accents and filters combine conjunctively', () => {
  const rows = [row('DE-001', { name: 'Müller', associations: [{ name: 'DGNB' }], contacts: [contact()] }), row('DE-002', { land: 'Bayern' })];
  assert.equal(core.filter(rows, { q: 'muller', land: 'Hamburg', discipline: 'Civil', association: 'DGNB', contact: 'direct' }).length, 1);
  assert.equal(core.filter(rows, { q: 'muller', land: 'Bayern' }).length, 0);
});
test('direct email filter does not treat a general mailbox as personal', () => {
  const rows = [row('DE-001', { contacts: [{ ...contact(), email_type: 'General' }] })];
  assert.equal(core.filter(rows, { contact: 'any' }).length, 1);
  assert.equal(core.filter(rows, { contact: 'direct' }).length, 0);
});

test('CSV preserves delimiters, quotes, accents and multiline fields', () => {
  const csv = core.csv([['Empresa', 'Nota'], ['Müller; KG', 'Dijo "sí"\nsegunda línea']]);
  assert.equal(csv, '\ufeff"Empresa";"Nota"\r\n"Müller; KG";"Dijo ""sí""\nsegunda línea"');
});
test('CSV neutralizes cells beginning with spreadsheet formula characters', () => {
  for (const value of ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\t=1+1', '\r=1+1'])
    assert.ok(core.csv([[value]]).startsWith('\ufeff"\''), value);
});
test('CSV neutralizes formula payloads after leading control whitespace', () => {
  for (const value of ['\n=1+1', ' \t=1+1'])
    assert.ok(core.csv([[value]]).startsWith('\ufeff"\''), JSON.stringify(value));
});

test('UI import preserves local notes by ID, merges new notes and is idempotent', async () => {
  const note = { status: 'Reunión', text: 'Nota local que debe sobrevivir' };
  const ui = await openUI({ publicData: pack([row()]), privateData: pack([row('DE-001', { contacts: [contact()] })]), notes: { 'DE-001': note }, other: { 'pct-intelligence-v1': 'OTHER-RADAR-STATE' } });
  const incoming = { ...pack([row('DE-001', { contacts: [contact()] })]), userNotes: { 'DE-001': { status: 'Sin contactar', text: 'Vieja' }, 'DE-002': { text: 'Nota importada' } } };
  await ui.import(incoming); await ui.import(incoming);
  const saved = JSON.parse(ui.memory.get(NOTES));
  assert.deepEqual(saved['DE-001'], note); assert.equal(saved['DE-002'].text, 'Nota importada');
  assert.equal(JSON.parse(ui.memory.get(KEY)).companies.length, 1);
  assert.equal(ui.memory.get('pct-intelligence-v1'), 'OTHER-RADAR-STATE');
});
test('UI writes contact data only to the private cache, not the public feed cache', async () => {
  const ui = await openUI({ publicData: pack([row()]) });
  await ui.import(pack([row('DE-001', { contacts: [contact()] })]));
  assert.ok(ui.memory.get(KEY).includes('persona@example.org'));
  assert.ok(!ui.memory.get(CACHE).includes('persona@example.org'));
  assert.equal(ui.requests.length, 1);
  assert.ok(ui.requests.every(r => !r.options.body && !r.options.method));
});
test('UI escapes imported text and rejects script/data source URLs', async () => {
  const malicious = row('DE-001', {
    name: '<img src=x onerror=alert(1)>', specialty: '<script>bad()</script>',
    website: 'javascript:alert(1)', company_source: 'data:text/html,test',
    contacts: [{ ...contact(), name: '<svg onload=alert(2)>', source: 'javascript:alert(3)' }]
  });
  const ui = await openUI({ publicData: pack([row()]), privateData: pack([malicious]) });
  const table = ui.get('content').innerHTML;
  assert.ok(table.includes('&lt;img')); assert.ok(!table.includes('<img src=x'));
  assert.ok(!/href="(?:javascript|data):/i.test(table));
  ui.detail('DE-001');
  const detail = ui.get('detailBody').innerHTML;
  assert.ok(detail.includes('&lt;svg')); assert.ok(!detail.includes('<svg onload'));
  assert.ok(!/href="(?:javascript|data):/i.test(detail));
});
test('UI permits HTTPS evidence links and marks new tabs noopener', async () => {
  const ui = await openUI({ publicData: pack([row('DE-001', { website: 'https://example.org/?x=1&y=2' })]) });
  const html = ui.get('content').innerHTML;
  assert.ok(html.includes('https://example.org/?x=1&amp;y=2'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});
test('UI export contains current company profiles, private contacts and notes', async () => {
  const ui = await openUI({ publicData: pack([row('DE-001', { name: 'Actualizado', verified_on: '2027-01-08' })]), privateData: pack([row('DE-001', { contacts: [contact()] })]), notes: { 'DE-001': { text: 'Seguimiento' } } });
  ui.tab('data'); ui.get('exportPrivate').onclick();
  const exported = JSON.parse(ui.downloads[0].blob.parts.join(''));
  assert.equal(exported.companies[0].name, 'Actualizado');
  assert.equal(exported.companies[0].contacts[0].email, 'persona@example.org');
  assert.equal(exported.userNotes['DE-001'].text, 'Seguimiento');
});
test('HTML loads the core before the UI and exposes an identifiable modal', () => {
  assert.ok(HTML.indexOf('src="contractors-core.js"') < HTML.indexOf('src="contractors.js"'));
  assert.ok(HTML.includes('<dialog id="detail"'));
});

const feedPath = path.join(root, 'data', 'contractors-de.json');

const fair = (companyId = 'DE-001', extra = {}) => ({
  company_id: companyId, company_name: 'Empresa de prueba',
  event_name: 'Feria de München', edition: '2027',
  start_date: '2027-02-04', end_date: '2027-02-05',
  exhibitor_status: 'Próxima confirmada', ...extra
});
test('fairPhase keeps a confirmed fair upcoming through its last day, then historical', () => {
  const input = fair();
  assert.equal(core.fairPhase(input, '2026-12-08'), 'upcoming');
  assert.equal(core.fairPhase(input, '2027-02-04'), 'upcoming');
  assert.equal(core.fairPhase(input, '2027-02-05'), 'upcoming');
  assert.equal(core.fairPhase(input, '2027-02-06'), 'historical');
  assert.equal(input.exhibitor_status, 'Próxima confirmada');
});
test('fairPhase never promotes an unconfirmed attendance or a missing date', () => {
  for (const today of ['2026-12-08', '2027-03-01']) {
    assert.equal(core.fairPhase(fair('DE-001', { exhibitor_status: 'Por confirmar' }), today), 'pending');
    assert.equal(core.fairPhase(fair('DE-001', { end_date: '' }), today), 'pending');
    assert.equal(core.fairPhase(fair('DE-001', { end_date: 'febrero de 2027' }), today), 'pending');
  }
});
test('fairFilter applies selected company IDs and phase together and orders the visits', () => {
  const input = [
    fair('DE-001'), fair('DE-002'),
    fair('DE-001', { start_date: '2027-01-11', end_date: '2027-01-15', event_name: 'BAU' }),
    fair('DE-001', { start_date: '2026-10-05', end_date: '2026-10-07', exhibitor_status: 'Histórica confirmada' })
  ];
  const selected = core.fairFilter(input, { companyIds: new Set(['DE-001']), phase: 'upcoming', today: '2026-12-08' });
  assert.equal(selected.length, 2);
  assert.deepEqual(selected.map(p => p.start_date), ['2027-01-11', '2027-02-04']);
  assert.equal(core.fairFilter(input, { companyIds: new Set(), phase: '', today: '2026-12-08' }).length, 0);
  assert.equal(core.fairFilter(input, { companyIds: new Set(['DE-001']), phase: 'historical', today: '2026-12-08' }).length, 1);
});
test('fairFilter supports accent-insensitive search and never reorders the source array', () => {
  const input = [fair(), fair('DE-002', { event_name: 'BAU', start_date: '2027-01-11', end_date: '2027-01-15' })];
  const before = JSON.stringify(input);
  assert.equal(core.fairFilter(input, { q: 'munchen', today: '2026-12-08' }).length, 1);
  core.fairFilter(input, { phase: '', today: '2026-12-08' });
  assert.equal(JSON.stringify(input), before);
});
test('real fair feed: matching company IDs, consistent dates, safe evidence and no contact collections', () => {
  const data = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
  assert.ok(Array.isArray(data.participations) && data.participations.length > 0, 'Generate the integrated fair feed before this gate.');
  assert.equal(data.new_contacts, undefined, 'Private research contacts must not enter the public feed.');
  const ids = new Set(data.companies.map(c => c.id));
  const seen = new Set();
  for (const p of data.participations) {
    assert.ok(ids.has(p.company_id), 'Unresolved fair company_id: ' + p.company_id);
    const key = [p.company_id, p.event_name, p.edition, p.exhibitor_entity].join('|');
    assert.ok(!seen.has(key), 'Duplicate company/edition/exhibitor relation: ' + key); seen.add(key);
    for (const field of ['start_date', 'end_date']) {
      assert.match(p[field], /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(Number.isFinite(Date.parse(p[field])), 'Invalid fair date: ' + p[field]);
    }
    assert.ok(p.start_date <= p.end_date, 'Reversed fair dates: ' + key);
    if (p.exhibitor_status === 'Próxima confirmada') assert.ok(p.end_date >= p.verified_on, key);
    if (p.exhibitor_status === 'Histórica confirmada') assert.ok(p.end_date < p.verified_on, key);
    for (const field of ['exhibitor_source', 'event_date_source']) assert.match(p[field], /^https?:\/\//i);
    for (const field of ['contacts', 'new_contacts', 'email', 'phone', 'contact_name', 'contact_email', 'contact_phone'])
      assert.ok(!p[field] || (Array.isArray(p[field]) && !p[field].length), 'Contact field in public fair: ' + field);
  }
});
test('real public feed: schema, IDs, count flags, URL safety and no contact data', () => {
  assert.ok(fs.existsSync(feedPath), 'Public feed is not present yet: generate it before running this gate.');
  const raw = fs.readFileSync(feedPath, 'utf8');
  const data = core.validate(JSON.parse(raw));
  assert.ok(data.companies.length > 0);
  assert.equal(new Set(data.companies.map(c => c.id)).size, data.companies.length);
  assert.ok(!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(raw), 'Public feed contains an email address.');
  for (const company of data.companies) {
    assert.ok(company.id.trim() === company.id && company.id.length > 0);
    assert.ok(company.count_as_company === undefined || typeof company.count_as_company === 'boolean');
    assert.equal((company.contacts || []).length, 0, 'Public company exposes contact records: ' + company.id);
    for (const key of ['email', 'phone', 'person', 'contact_name', 'contact_email', 'contact_phone'])
      assert.ok(!company[key], 'Public company exposes a contact field: ' + key);
    for (const field of ['website', 'company_source', 'capacity_source']) {
      if (!company[field]) continue;
      for (const url of String(company[field]).split(/\s*\|\s*|\n/))
        assert.match(url, /^https?:\/\//i, company.id + ' ' + field);
    }
  }
});

(async function main() {
  let passed = 0, failed = 0;
  for (const { name, fn } of cases) {
    try { await fn(); passed++; console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name + '\n  ' + error.message); }
  }
  console.log('\nContractors tests: ' + passed + ' passed; ' + failed + ' failed.');
  process.exitCode = failed ? 1 : 0;
})();
