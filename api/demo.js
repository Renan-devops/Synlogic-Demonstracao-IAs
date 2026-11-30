const worker = 'https://synlogic-demo-ia.renancttpessoal.workers.dev';
const routes = new Map([['leads', '/api/leads'], ['chat', '/api/chat']]);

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
  const body = JSON.stringify(data);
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
    return res.status(upstream.status).json(result);
  } catch {
    return res.status(502).json({ error: 'O serviço de demonstração está indisponível. Tente novamente.' });
  }
};
