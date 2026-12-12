'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const agenda = require('../hamburg-agenda.js');
const filename = process.argv[2] || path.join(__dirname, '../data/hamburg-agenda.json');
const candidate = JSON.parse(fs.readFileSync(filename, 'utf8'));
agenda.validateFeed(candidate);

const base = {
  schemaVersion: 1, timezone: 'Europe/Berlin',
  generatedAt: '2026-12-12T22:00:00Z', coverageFrom: '2026-12-12', coverageUntil: '2027-01-09',
};
const event = {
  id: 'hh-luma-fixture1', name: 'Jornada de ensayo', organizer: 'Organización de prueba',
  startDate: '2026-12-16', startTime: '11:30', endDate: null, endTime: '12:30',
  format: 'onsite', venue: 'Hamburgo', dateStatus: 'confirmed', access: 'approval',
  sourceUrl: 'https://luma.com/fixture1', registrationUrl: null, checkedOn: '2026-12-12',
};
const clone = (fields={}) => ({...event, ...fields});
const feed = (...events) => ({...base,events});
const withNoSource = { ...base, generatedAt: '2026-12-12T23:00:00Z', events: [] };

assert.equal(agenda.publicUrl('https://lu.ma/fixture1/?utm_source=landing'), event.sourceUrl);
assert.equal(agenda.publicUrl('https://luma.com/fixture1?tk=private'), null);
assert.equal(agenda.publicUrl('https://calendar.google.com/calendar/x'), null);
assert.equal(agenda.publicUrl('https://events.teams.microsoft.com/event/xyz'), null);
assert.equal(agenda.publicUrl('https://docs.google.com/document/d/identifier'), null);
assert.equal(agenda.publicUrl('https://public.example.test/foo#token=private'), null);
assert.equal(agenda.publicUrl('https://wow@luma.com/fixture1'), null);
assert.equal(agenda.publicUrl('javascript:alert(1)'), null);
assert.throws(() => agenda.validateFeed(withNoSource), /Cabecera/); // Midnight in Berlin changed the local date.
assert.throws(() => agenda.validateFeed({...feed(event),coverageUntil:'2027-01-10'}), /Cabecera/);
assert.throws(() => agenda.validateFeed(feed(clone({venue:'Personal: name@example.org'}))), /Ficha/);
assert.throws(() => agenda.validateFeed(feed(clone({rsvp:'confirmed'}))), /Ficha/);
assert.throws(() => agenda.validateFeed(feed(clone({sourceUrl:'https://luma.com/fixture1?utm_campaign=x'}))), /Ficha/);
assert.throws(() => agenda.validateFeed(feed(clone({checkedOn:'2026-12-13'}))), /Ficha/);
assert.throws(() => agenda.validateFeed(feed(clone({startDate:'2026-12-32'}))), /Ficha/);
assert.throws(() => agenda.validateFeed(feed(clone({endTime:'10:00'}))), /Fechas/);
assert.throws(() => agenda.validateFeed(feed(clone({startDate:'2027-01-09'}))), /Fechas/);
assert.throws(() => agenda.validateFeed(feed(event,event)), /duplicado/);
assert.throws(() => agenda.validateFeed(feed(event,clone({id:'hh-test-duplicate',name:'Otro título',registrationUrl:event.sourceUrl,sourceUrl:'https://example.org/other'}))), /duplicado/);
assert.throws(() => agenda.validateFeed(feed(event,clone({id:'hh-test-duplicate',sourceUrl:'https://example.org/other'}))), /duplicado/);
const endDay = clone({id:'hh-luma-fixture2', startDate:'2027-01-08',sourceUrl:'https://luma.com/fixture2'});
const cancelled = clone({id:'hh-luma-fixture3',sourceUrl:'https://luma.com/fixture3',startDate:'2026-12-17',dateStatus:'cancelled'});
const wholeDay = clone({id:'hh-luma-fixture4',sourceUrl:'https://luma.com/fixture4',startDate:'2026-12-16',startTime:null,endTime:null,dateStatus:'provisional'});
const running = clone({id:'hh-luma-fixture5',sourceUrl:'https://luma.com/fixture5',startDate:'2026-12-15',endDate:'2026-12-16',endTime:'16:00'});
const cityToday = new Date('2026-12-12T22:30:00Z');
const current = feed(event,endDay,cancelled,wholeDay,running);
assert.equal(agenda.selectAgenda(current,cityToday).through, '2027-01-08');
assert.deepEqual(agenda.selectAgenda(current,cityToday).rows.map(r=>r.id), [running.id,event.id,wholeDay.id,endDay.id]);
assert.ok(agenda.selectAgenda(current,new Date('2026-12-16T11:29:00Z')).rows.some(row=>row.id===event.id));
assert.ok(!agenda.selectAgenda(current,new Date('2026-12-16T11:30:00Z')).rows.some(row=>row.id===event.id));
assert.deepEqual(agenda.selectAgenda(current,new Date('2026-12-16T11:31:00Z')).rows.map(r=>r.id), [running.id,wholeDay.id,endDay.id]);
assert.ok(agenda.selectAgenda(current,new Date('2027-01-08T23:00:00Z')).expired);
assert.match(agenda.render(current,'',cityToday), /requiere aprobación/);
assert.match(agenda.render(current,'',cityToday), /Fecha provisional/);
assert.match(agenda.render(current,'',cityToday), /horario pendiente/);
assert.match(agenda.render(current,'',cityToday), /rel="noopener noreferrer"/);
assert.match(agenda.render(feed(clone({access:'closed'})),'',cityToday), /Inscripciones cerradas/);
assert.match(agenda.render(current,'',new Date('2027-01-10T00:00:00Z')), /Pendiente de nueva publicación/);
assert.doesNotMatch(agenda.render(current,'',new Date('2027-01-10T00:00:00Z')), /Jornada de ensayo/);
assert.match(agenda.render(null,'La agenda no se pudo cargar.',cityToday), /no se pudo cargar/);
assert.match(agenda.render(feed(),' ',cityToday), /No quedan eventos verificados/);

const summerBase = {...base,generatedAt:'2027-03-26T23:15:00Z',coverageFrom:'2027-03-27',coverageUntil:'2027-04-24'};
assert.equal(agenda.selectAgenda({...summerBase,events:[]},new Date('2027-03-28T22:15:00Z')).from,'2027-03-29');
const dst = clone({startDate:'2027-03-29',startTime:'00:05',endTime:'00:30',checkedOn:'2027-03-27'});
assert.equal(agenda.selectAgenda({...summerBase,events:[dst]},new Date('2027-03-28T22:15:00Z')).rows.length,1);
assert.equal(agenda.selectAgenda({...summerBase,events:[dst]},new Date('2027-03-28T22:30:00Z')).rows.length,0);

console.log('Agenda: feed publicado/candidato válido (' + candidate.events.length + ' fichas); fechas Berlín/CET/CEST, límite 28 días, anulaciones, expiración, enlaces y deduplicación comprobados.');
