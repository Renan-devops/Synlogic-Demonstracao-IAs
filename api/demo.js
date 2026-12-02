const worker = 'https://synlogic-demo-ia.renancttpessoal.workers.dev';
const routes = new Map([['leads', '/api/leads'], ['chat', '/api/chat'], ['marketing', '/api/leads']]);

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
  const phone = field('phone');
  const selectedSegment = field('segment');
  const segment = marketingSegments.get(selectedSegment);
  const otherSegment = segment === 'outro' ? (selectedSegment === 'Outro' ? field('otherSegment') : selectedSegment) : '';
  const audience = field('audience');
  const profile = field('profile');
  const result = field('result');
  const objectives = choices('objectives', marketingObjectives);
  const channels = choices('channels', marketingChannels);
  if (data.consent !== true) throw new Error('Autorize o contato pelo WhatsApp para enviar.');
  if (name.length < 2 || name.length > 70 || company.length < 2 || company.length > 90 || phone.length > 19 || !phone) {
    throw new Error('Confira o nome, a empresa e o WhatsApp informado.');
  }
  if (!segment || (segment === 'outro' && (otherSegment.length < 2 || otherSegment.length > 55))) {
    throw new Error('Informe o segmento da sua empresa.');
  }
  if (audience.length < 2 || audience.length > 95 || !objectives.length || objectives.length > 2 ||
      !channels.length || (channels.length > 1 && channels.includes('Ainda não divulgo')) || result.length > 125) {
    throw new Error('Confira as respostas sobre público, objetivo e canais.');
  }
  if (profile) {
    let url;
    try { url = new URL(profile); } catch {}
    if (!url || !['https:', 'http:'].includes(url.protocol) || profile.length > 120) {
      throw new Error('O link do perfil ou site deve começar com https:// ou http://.');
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
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return res.status(415).json({ error: 'Use JSON.' });
  }
  const { action, data } = req.body || {};
  const route = routes.get(action);
  if (!route || !data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ error: 'Solicitação inválida.' });
  }
  let upstreamData = data;
  if (action === 'marketing') {
    try { upstreamData = marketingLead(data); }
    catch (error) { return res.status(400).json({ error: error.message }); }
  }
  const body = JSON.stringify(upstreamData);
  if (Buffer.byteLength(body) > 48_000) return res.status(413).json({ error: 'Solicitação grande demais.' });
  try {
    const upstream = await fetch(worker + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: worker },
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
      body,
    });
    const result = await upstream.json();
    if (action === 'marketing' && result.saved) return res.status(upstream.status).json({ saved: true });
    return res.status(upstream.status).json(result);
  } catch {
    return res.status(502).json({ error: 'O serviço de demonstração está indisponível. Tente novamente.' });
  }
};
