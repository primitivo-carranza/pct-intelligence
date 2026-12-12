/* Read-only public agenda. It does not import, store or send anything. */
(function (root) {
  'use strict';
  const ZONE = 'Europe/Berlin';
  const accessLabel = {
    registration: 'Inscripción en la web del evento',
    approval: 'La inscripción requiere aprobación del organizador',
    public: 'Acceso público indicado por el organizador',
    waitlist: 'Lista de espera anunciada',
    closed: 'Inscripciones cerradas',
    unknown: 'Consultar condiciones con el organizador',
  };
  const formatLabel = { onsite: 'Presencial', online: 'En línea', hybrid: 'Híbrido' };
  const dateStatusLabel = { confirmed: '', provisional: 'Fecha provisional', cancelled: 'Cancelado' };
  const feedFields = ['schemaVersion', 'timezone', 'generatedAt', 'coverageFrom', 'coverageUntil', 'events'];
  const eventFields = [
    'id', 'name', 'organizer', 'startDate', 'startTime', 'endDate', 'endTime',
    'format', 'venue', 'dateStatus', 'access', 'sourceUrl', 'registrationUrl', 'checkedOn',
  ];
  const msDay = 864e5;
  const wallClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const calendarLabel = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });

  function berlinDateTime(now) {
    const p = Object.fromEntries(wallClock.formatToParts(now).map(({ type, value }) => [type, value]));
    return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }

  function dateOK(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const t = Date.parse(value);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
  }

  function addDays(day, offset) {
    return new Date(Date.parse(day) + offset * msDay).toISOString().slice(0, 10);
  }

  function fieldObject(value, fields) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
  }

  function publicText(value, maxLength) {
    return typeof value === 'string' && value === value.trim() && value.length > 0 &&
      value.length <= maxLength && !/[\n\r\t<>]|mailto:|\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\//i.test(value);
  }

  function normalizeKey(value) {
    return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function publicUrl(value) {
    if (typeof value !== 'string' || value.length > 350 || value !== value.trim() || /\s/.test(value)) return null;
    let u;
    try { u = new URL(value); } catch { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port ||
        !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname) ||
        /(?:^|\.)(?:mail|outlook|teams|calendar|drive|docs|login|zoom|meet|webex)\./i.test(u.hostname) ||
        /(?:^|\.)(?:zoom\.us|webex\.com|sharepoint\.com|office365\.com|aka\.ms|bit\.ly|tinyurl\.com|t\.co|localhost)$/i.test(u.hostname) ||
        /\/(?:meetup-join|joinmeeting|tickets?\/[^/]+\/[^/]+|login|oauth|invitation|invite)(?:\/|$)/i.test(u.pathname) ||
        /%40|@/.test(u.pathname) || /token|ticket|invite|signature|secret|passcode|\bpwd=/i.test(u.hash)) return null;
    for (const [key] of u.searchParams) {
      if (!/^(?:utm_[a-z0-9_]+|fbclid|gclid|msclkid|eventOrigin|aff)$/i.test(key)) return null;
    }
    u.search = '';
    if (u.hostname === 'www.luma.com' || u.hostname === 'lu.ma' || u.hostname === 'www.lu.ma') u.hostname = 'luma.com';
    if (u.hostname === 'luma.com' && !/^\/[a-z\d][a-z\d-]+\/?$/i.test(u.pathname)) return null;
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
    return u.href;
  }

  function platformKeys(row) {
    return Array.from(new Set([row.sourceUrl, row.registrationUrl].filter(Boolean).map(value => {
      const u = new URL(value);
      if (u.hostname === 'luma.com') return 'luma:' + u.pathname.toLowerCase();
      const id = /(?:^|-)tickets?-(\d{9,})$/i.exec(u.pathname);
      if (/(?:^|\.)eventbrite\.[a-z.]+$/i.test(u.hostname) && id) return 'eventbrite:' + id[1];
      const meetup = /\/events\/(\d+)$/i.exec(u.pathname);
      return /(?:^|\.)meetup\.com$/i.test(u.hostname) && meetup ? 'meetup:' + meetup[1] : '';
    }).filter(Boolean)));
  }

  const timeOK = value => value === null || (typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));

  function validateFeed(feed) {
    if (!fieldObject(feed, feedFields) || feed.schemaVersion !== 1 || feed.timezone !== ZONE ||
        typeof feed.generatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(feed.generatedAt) ||
        !Number.isFinite(Date.parse(feed.generatedAt)) ||
        new Date(feed.generatedAt).toISOString() !== feed.generatedAt.replace(/Z$/, '.000Z') ||
        !dateOK(feed.coverageFrom) || !dateOK(feed.coverageUntil) ||
        berlinDateTime(new Date(feed.generatedAt)).day !== feed.coverageFrom ||
        addDays(feed.coverageFrom, 28) !== feed.coverageUntil ||
        !Array.isArray(feed.events) || feed.events.length > 190) throw Error('Cabecera o cobertura de agenda no válida');
    const ids = new Set(), keys = new Set();
    for (const row of feed.events) {
      if (!fieldObject(row, eventFields) || typeof row.id !== 'string' || !/^[a-z][a-z0-9-]{2,110}$/.test(row.id) ||
          !publicText(row.name, 160) || !publicText(row.organizer, 100) || !publicText(row.venue, 160) ||
          !dateOK(row.startDate) || (row.endDate !== null && !dateOK(row.endDate)) ||
          !timeOK(row.startTime) || !timeOK(row.endTime) ||
          (row.startTime === null && row.endTime !== null) ||
          !dateOK(row.checkedOn) || row.checkedOn > feed.coverageFrom ||
          !Object.hasOwn(formatLabel, row.format) || !Object.hasOwn(dateStatusLabel, row.dateStatus) ||
          !Object.hasOwn(accessLabel, row.access) ||
          !publicUrl(row.sourceUrl) || publicUrl(row.sourceUrl) !== row.sourceUrl ||
          (row.registrationUrl !== null && (!publicUrl(row.registrationUrl) || publicUrl(row.registrationUrl) !== row.registrationUrl))) {
        throw Error('Ficha pública no válida');
      }
      const endDay = row.endDate || row.startDate;
      if (endDay < row.startDate || endDay < feed.coverageFrom || row.startDate >= feed.coverageUntil ||
          (endDay === row.startDate && row.startTime !== null && row.endTime !== null && row.endTime <= row.startTime)) {
        throw Error('Fechas de evento no válidas: ' + row.id);
      }
      const logicalKey = [normalizeKey(row.organizer), normalizeKey(row.name), row.startDate, row.startTime].join('|');
      const canonicalKeys = ['event:' + logicalKey, ...platformKeys(row)];
      if (ids.has(row.id) || canonicalKeys.some(key => keys.has(key))) throw Error('Evento duplicado: ' + row.id);
      ids.add(row.id);
      canonicalKeys.forEach(key => keys.add(key));
    }
    return feed;
  }

  function selectAgenda(feed, now = new Date()) {
    validateFeed(feed);
    const clock = berlinDateTime(now);
    const endExclusive = addDays(clock.day, 28);
    // Calendar-day window in Berlin. Exact known end times expire on the minute.
    const rows = feed.events.filter(row => {
      if (row.dateStatus === 'cancelled' || row.startDate >= endExclusive) return false;
      const endDate = row.endDate || row.startDate;
      const endTime = row.endTime || (endDate === row.startDate ? row.startTime : null);
      return endDate > clock.day || (endDate === clock.day && (endTime === null || endTime >= clock.time &&
        (row.endTime === null || endTime > clock.time)));
    }).sort((a, b) => a.startDate.localeCompare(b.startDate) ||
      (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99') || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return {
      rows, from: clock.day, through: addDays(endExclusive, -1), publishedThrough: addDays(feed.coverageUntil, -1),
      lastUpdated: berlinDateTime(new Date(feed.generatedAt)).day, expired: clock.day >= feed.coverageUntil,
    };
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  const prettyDate = day => calendarLabel.format(new Date(day));
  function link(label, url) {
    return '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + label + ' ↗</a>';
  }
  function prettyTime(row) {
    const range = prettyDate(row.startDate);
    if (row.endDate && row.endDate !== row.startDate) {
      return range + (row.startTime ? ' · ' + row.startTime : '') + ' a ' +
        prettyDate(row.endDate) + (row.endTime ? ' · ' + row.endTime : '');
    }
    return range + (row.startTime ? ' · ' + row.startTime + (row.endTime ? '–' + row.endTime : '') : ' · horario pendiente');
  }

  function render(feed, message, now = new Date()) {
    const title = '<h3>Agenda de Hamburgo · próximas 4 semanas</h3>';
    if (!feed) return title + '<p class="muted" role="status">' + escapeHtml(message) + '</p>';
    const view = selectAgenda(feed, now);
    const details = '<p class="muted" role="status">' + prettyDate(view.from) + ' a ' + prettyDate(view.through) +
      ' · hora de Hamburgo · última edición: ' + prettyDate(view.lastUpdated) + ' (comprobada hasta ' +
      prettyDate(view.publishedThrough) + ').</p>';
    if (view.expired) return title + details + '<p>La última edición ya terminó. Pendiente de nueva publicación.</p>';
    const cards = view.rows.map(row => {
      const access = accessLabel[row.access];
      const cta = row.registrationUrl && row.registrationUrl !== row.sourceUrl
        ? link('Ficha oficial', row.sourceUrl) + ' · ' + link('Inscripción', row.registrationUrl)
        : link('Ver ficha oficial', row.sourceUrl);
      return '<li><article data-agenda-id="' + escapeHtml(row.id) + '"><p class="agenda-date">' +
        escapeHtml(prettyTime(row)) + (row.dateStatus === 'provisional' ? ' <span>· Fecha provisional</span>' : '') +
        '</p><h4>' + escapeHtml(row.name) + '</h4><p>' + escapeHtml(row.organizer) + ' · ' +
        formatLabel[row.format] + ' · ' + escapeHtml(row.venue) +
        '</p><p class="muted">' + access + '</p><p>' + cta + '</p></article></li>';
    }).join('');
    return title + details + (cards ? '<ul class="agenda-cards">' + cards + '</ul>'
      : '<p>No quedan eventos verificados en esta edición para el intervalo visible.</p>');
  }

  const api = { ZONE, addDays, publicUrl, validateFeed, selectAgenda, render };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PCTHamburgAgenda = api;
})(typeof globalThis === 'object' ? globalThis : this);
