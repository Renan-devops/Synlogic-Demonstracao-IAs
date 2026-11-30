const leadForm = $('leadForm');
const chatForm = $('chatForm');
const chatInput = $('chatText');
const leadButton = leadForm.querySelector('button[type="submit"]');
const sendButton = chatForm.querySelector('button[type="submit"], button');
const supportedSegments = { salao: 'salao', barbearia: 'barbearia', clinica: 'clinica' };
const segmentLabels = Object.fromEntries(Array.from($('niche').options, option => [option.value, option.textContent]));
const goals = { atendimento: 'Atendimento mais ágil', agenda: 'Agendamentos', vendas: 'Follow-up', marketing: 'Marketing e comunicação' };

let registration = null;
let saving = false;
let chat = null;

async function requestDemo(action, data, signal) {
  const response = await fetch('/api/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, data }),
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'O serviço está indisponível. Tente novamente.');
  return result;
}

leadForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (saving || !leadForm.reportValidity()) return;
  const name = $('name').value.trim();
  const company = $('company').value.trim();
  const niche = $('niche').value;
  const segment = supportedSegments[niche] || 'outro';
  const data = {
    name,
    company,
    segment,
    otherSegment: segment === 'outro' ? segmentLabels[niche] : '',
    challenges: [goals[$('goal').value]],
    phone: $('phone').value.trim(),
    consent: $('consent').checked,
  };
  const status = $('leadStatus');
  saving = true;
  leadButton.disabled = true;
  status.hidden = false;
  status.textContent = 'Salvando cadastro…';
  try {
    const key = JSON.stringify(data);
    if (registration?.key !== key) {
      const result = await requestDemo('leads', data);
      if (!result.saved || !result.sessionToken) throw new Error('O serviço não confirmou o cadastro.');
      registration = { key, sessionToken: result.sessionToken, name, company, challenges: data.challenges };
    }
    lead = { name, company, niche };
    $('welcome').textContent = `${name}, escolha uma demonstração para ${company}.`;
    renderOptions();
    show('choosePanel');
    status.hidden = true;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    saving = false;
    leadButton.disabled = false;
  }
});

function leaveChat(panel) {
  chat?.controller.abort();
  chat = null;
  show(panel);
}

$('backForm').addEventListener('click', () => leaveChat('formPanel'));
$('backChoose').addEventListener('click', () => leaveChat('choosePanel'));
$('startDemo').addEventListener('click', () => {
  if (!registration) return;
  chat?.controller.abort();
  chat = { history: [], bookings: [], controller: new AbortController(), sending: false };
  chatInput.value = '';
  chatInput.disabled = false;
  sendButton.disabled = false;
  startChat();
});

chatForm.addEventListener('submit', async event => {
  event.preventDefault();
  const session = chat;
  const message = chatInput.value.trim();
  if (!session || session.sending || !message) return;
  session.sending = true;
  chatInput.disabled = true;
  sendButton.disabled = true;
  chatInput.value = '';
  addMessage(message, 'user');
  const bubble = $('messages').lastElementChild;
  const history = [...session.history.slice(-18), { role: 'user', content: message }];
  try {
    const result = await requestDemo('chat', {
      sessionToken: registration.sessionToken,
      name: registration.name,
      company: registration.company,
      segment: current === 'recepcao' ? 'clinica' : current,
      otherSegment: '',
      challenges: registration.challenges,
      history,
      bookings: session.bookings,
    }, session.controller.signal);
    if (chat !== session) return;
    if (typeof result.reply !== 'string' || !result.reply.trim()) throw new Error('A demonstração não retornou uma resposta.');
    addMessage(result.reply, 'bot');
    session.history = [...history, { role: 'assistant', content: result.reply }];
    if (Array.isArray(result.bookings)) session.bookings = result.bookings;
  } catch (error) {
    if (chat !== session) return;
    bubble.remove();
    chatInput.value = message;
    addMessage(error.message + ' Você pode tentar enviar novamente.', 'bot');
  } finally {
    if (chat === session) {
      session.sending = false;
      chatInput.disabled = false;
      sendButton.disabled = false;
      chatInput.focus();
    }
  }
});
