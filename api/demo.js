const worker = 'https://synlogic-demo-ia.renancttpessoal.workers.dev';
const routes = new Map([['leads', '/api/leads'], ['chat', '/api/chat'], ['marketing', '/api/leads']]);
const marketingSubmissions = new Map();
const submissionTtl = 15 * 60_000;

function normalizePhone(value) {
  if (!/^\+?[\d\s().-]+$/.test(value)) return '';
  const digits = value.replace(/\D/g, '');
  const national = digits.length >= 12 && digits.startsWith('55') ? digits.slice(2) : digits;
  return /^[1-9][1-9](?:9\d{8}|[2-5]\d{7})$/.test(national) ? '+55' + national : '';
}

function invalidField(field, message) {
  return Object.assign(new Error(message), { field });
}

const marketingSegments = new Map([
  ['Salão de beleza / Estética', 'salao'], ['Barbearia', 'barbearia'], ['Clínica / Consultório', 'clinica'],
  ['Comércio', 'outro'], ['Serviços', 'outro'], ['Saúde', 'outro'], ['Alimentação', 'outro'],
  ['Educação', 'outro'], ['Tecnologia', 'outro'], ['Outro', 'outro'],
]);
const marketingObjectives = new Set([
  'Ganhar visibilidade', 'Atrair mais clientes', 'Lançar um produto ou serviço',
  'Melhorar o posicionamento', 'Organizar o conteúdo',
]);
const marketingChannels = new Set(['Instagram', 'Site', 'Google', 'WhatsApp', 'Indicação', 'Ainda não divulgo']);

function marketingLead(data) {
  const field = key => typeof data[key] === 'string' ? data[key].replace(/\s+/g, ' ').trim() : '';
  const choices = (key, allowed) => Array.isArray(data[key]) && data[key].every(value => allowed.has(value))
    ? [...new Set(data[key])] : [];
  const name = field('name');
  const company = field('company');
  const phone = normalizePhone(field('phone'));
  const selectedSegment = field('segment');
  const segment = marketingSegments.get(selectedSegment);
  const otherSegment = segment === 'outro' ? (selectedSegment === 'Outro' ? field('otherSegment') : selectedSegment) : '';
  const audience = field('audience');
  let profile = typeof data.profile === 'string' ? data.profile.trim() : '';
  const result = field('result');
  const objectives = choices('objectives', marketingObjectives);
  const channels = choices('channels', marketingChannels);
  if (data.consent !== true) throw invalidField('consent', 'Autorize o contato pelo WhatsApp para enviar.');
  if (name.length < 2 || name.length > 70) throw invalidField('name', 'Confira seu nome.');
  if (company.length < 2 || company.length > 90) throw invalidField('company', 'Confira o nome da empresa.');
  if (!phone) throw invalidField('phone', 'Informe um WhatsApp brasileiro válido com DDD.');
  if (!segment || (segment === 'outro' && (otherSegment.length < 2 || otherSegment.length > 55))) {
    throw invalidField(segment === 'outro' ? 'otherSegment' : 'segment', 'Informe o segmento da sua empresa.');
  }
  if (audience.length < 2 || audience.length > 95) throw invalidField('audience', 'Confira a descrição do público.');
  if (!objectives.length || objectives.length > 2) throw invalidField('objective', 'Escolha um ou dois motivos.');
  if (!channels.length || (channels.length > 1 && channels.includes('Ainda não divulgo'))) {
    throw invalidField('channel', 'Escolha os canais usados ou marque “Ainda não divulgo”.');
  }
  if (result.length > 125) throw invalidField('result', 'Encurte o resultado esperado.');
  if (profile) {
    if (!/^[a-z][a-z\d+.-]*:/i.test(profile)) profile = 'https://' + profile;
    let url;
    try { url = new URL(profile); } catch {}
    if (!url || !['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.') ||
        url.username || url.password || profile.length > 120 || /\s/.test(profile)) {
      throw invalidField('profile', 'Informe um endereço válido de perfil ou site.');
    }
  }
  const pain = [
    'Origem: Marketing',
    'Público: ' + audience,
    'Motivo da procura: ' + objectives.join(', '),
    'Canais atuais: ' + channels.join(', '),
    profile && 'Perfil ou site: ' + profile,
    result && 'Resultado esperado: ' + result,
  ].filter(Boolean).join(' | ');
  if (pain.length > 600) throw new Error('Encurte o link ou o resultado esperado e tente novamente.');
  return { name, company, phone, segment, otherSegment, pain, consent: true, challenges: [] };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }
  if (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && new URL(req.headers.origin, 'https://invalid.invalid').host !== req.headers.host)) {
    return res.status(403).json({ error: 'Origem não autorizada.' });
  }
  const contentType = req.headers['content-type'] || '';
  const nativeForm = /^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(contentType);
  let requestId;
  let request = req.body || {};
  if (nativeForm) {
    const encoded = typeof req.body === 'string' ? new URLSearchParams(req.body).get('marketingPayload') : request.marketingPayload;
    try {
      if (typeof encoded !== 'string' || encoded.length > 4000) throw new Error();
      const envelope = JSON.parse(encoded);
      if (!/^[0-9a-f-]{36}$/i.test(envelope.requestId)) throw new Error();
      requestId = envelope.requestId;
      request = { action: 'marketing', data: envelope.data };
    } catch {
      return res.status(400).end('Formulário inválido.');
    }
  } else if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return res.status(415).json({ error: 'Use JSON.' });
  }
  const reply = (status, result) => {
    if (!nativeForm) return res.status(status).json(result);
    const message = JSON.stringify({ requestId, saved: result.saved === true, error: result.error, field: result.field }).replace(/</g, '\\u003c');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(status).end('<!doctype html><meta charset="utf-8"><script>parent.postMessage(' + message + ',location.origin)</script>');
  };
  const { action, data } = request;
  const route = routes.get(action);
  if (!route || !data || typeof data !== 'object' || Array.isArray(data)) {
    return reply(400, { error: 'Solicitação inválida.' });
  }
  let upstreamData = data;
  if (action === 'marketing') {
    try { upstreamData = marketingLead(data); }
    catch (error) { return reply(400, { error: error.message, field: error.field }); }
  }
  const body = JSON.stringify(upstreamData);
  if (Buffer.byteLength(body) > 48_000) return reply(413, { error: 'Solicitação grande demais.' });
  async function forward() {
    const upstream = await fetch(worker + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: worker },
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
      body,
    });
    return { status: upstream.status, result: await upstream.json() };
  }
  let submission;
  try {
    if (requestId) {
      const now = Date.now();
      for (const [id, entry] of marketingSubmissions) {
        if (entry.expiresAt <= now) marketingSubmissions.delete(id);
      }
      submission = marketingSubmissions.get(requestId);
      if (!submission) {
        if (marketingSubmissions.size >= 1000) return reply(503, { error: 'O formulário está ocupado. Tente novamente em instantes.' });
        submission = { expiresAt: now + submissionTtl, response: forward() };
        marketingSubmissions.set(requestId, submission);
      }
    }
    const { status, result } = await (submission ? submission.response : forward());
    if (action === 'marketing' && result.saved === true) return reply(status, { saved: true });
    if (submission && marketingSubmissions.get(requestId) === submission) marketingSubmissions.delete(requestId);
    return reply(status, result);
  } catch {
    if (submission && marketingSubmissions.get(requestId) === submission) marketingSubmissions.delete(requestId);
    return reply(502, { error: 'O serviço de demonstração está indisponível. Tente novamente.' });
  }
};
