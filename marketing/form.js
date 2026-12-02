const form = document.querySelector('#marketing-form');
const steps = Array.from(form.querySelectorAll('.step'));
const next = document.querySelector('#next');
const back = document.querySelector('#back');
const error = document.querySelector('#form-error');
const segment = form.elements.segment;
const otherSegment = form.elements.otherSegment;
const objectives = Array.from(form.querySelectorAll('[name="objective"]'));
const channels = Array.from(form.querySelectorAll('[name="channel"]'));
let current = 0;
let sending = false;

function showError(message) {
  error.textContent = message;
  error.hidden = !message;
}

function goTo(index) {
  current = index;
  steps.forEach((step, position) => { step.hidden = position !== current; });
  back.hidden = current === 0;
  next.textContent = current === steps.length - 1 ? 'Enviar respostas' : 'Continuar';
  document.querySelector('#progress-label').textContent = `Etapa ${current + 1} de ${steps.length}`;
  document.querySelector('#progress-bar').style.width = `${(current + 1) * 100 / steps.length}%`;
  showError('');
  steps[current].querySelector('h2').focus();
}

segment.addEventListener('change', () => {
  const other = segment.value === 'Outro';
  document.querySelector('#other-field').hidden = !other;
  otherSegment.required = other;
  otherSegment.disabled = !other;
});
otherSegment.disabled = true;
objectives.forEach(input => input.addEventListener('change', () => {
  const full = objectives.filter(option => option.checked).length === 2;
  objectives.forEach(option => { option.disabled = full && !option.checked; });
}));
channels.forEach(input => input.addEventListener('change', () => {
  if (!input.checked) return;
  channels.forEach(option => {
    if (option !== input && (input.value === 'Ainda não divulgo' || option.value === 'Ainda não divulgo')) option.checked = false;
  });
}));
back.addEventListener('click', () => { if (!sending) goTo(current - 1); });

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending) return;
  showError('');
  for (const control of steps[current].querySelectorAll('input, select, textarea')) {
    if (!control.reportValidity()) return;
  }
  if (current === 2 && !objectives.some(input => input.checked)) {
    showError('Escolha pelo menos um motivo.');
    objectives[0].focus();
    return;
  }
  if (current === 3 && !channels.some(input => input.checked)) {
    showError('Escolha um canal ou marque “Ainda não divulgo”.');
    channels[0].focus();
    return;
  }
  if (current < steps.length - 1) {
    goTo(current + 1);
    return;
  }

  const fields = new FormData(form);
  const data = Object.fromEntries(fields);
  data.objectives = fields.getAll('objective');
  data.channels = fields.getAll('channel');
  data.consent = form.elements.consent.checked;
  sending = true;
  next.disabled = back.disabled = true;
  next.textContent = 'Enviando…';
  try {
    const response = await fetch('/api/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'marketing', data }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.saved) throw new Error(result?.error || 'O servidor não confirmou o cadastro.');
    form.reset();
    form.hidden = true;
    const success = document.querySelector('#success');
    success.hidden = false;
    success.querySelector('h2').focus();
  } catch (reason) {
    showError(reason instanceof TypeError ? 'Não conseguimos conectar ao servidor. Suas respostas continuam no formulário. Tente novamente.' : reason.message);
  } finally {
    sending = false;
    next.disabled = back.disabled = false;
    next.textContent = 'Enviar respostas';
  }
});
