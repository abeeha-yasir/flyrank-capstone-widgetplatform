// Honeypot spam control: the widget renders a field named `website` that is
// hidden from humans with CSS but visible to naive bots that fill every
// input on a form. A human never fills it; a bot usually does.
const HONEYPOT_FIELD = 'website';

function isHoneypotTripped(formData) {
  const value = formData && formData[HONEYPOT_FIELD];
  return typeof value === 'string' && value.trim().length > 0;
}

module.exports = { HONEYPOT_FIELD, isHoneypotTripped };
