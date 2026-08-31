// Confirmation email side effect. Deliberately isolated in its own module
// and always called from a try/catch at the call site: this action must
// never be able to take the submission down with it (Requirement/Probe 5).

async function sendConfirmationEmail({ to, widgetTitle }) {
  if (process.env.FAIL_EMAIL === 'true') {
    // Lets us prove, on demand, that a thrown error here does not bubble
    // up and break the submission response.
    throw new Error('simulated email provider outage');
  }

  const mode = process.env.EMAIL_MODE || 'console';

  if (mode === 'console') {
    console.log(`[email] (console mode) confirmation -> ${to} for widget "${widgetTitle}"`);
    return { delivered: true, mode: 'console' };
  }

  if (mode === 'mailpit') {
    // Mailpit exposes a local SMTP catcher on :1025 by default. Wire in
    // nodemailer here if you run Mailpit; left as console fallback so the
    // $0/no-setup path always works out of the box.
    console.log(`[email] (mailpit mode requested, no SMTP client wired) -> ${to}`);
    return { delivered: true, mode: 'mailpit-stub' };
  }

  console.log(`[email] unknown EMAIL_MODE="${mode}", falling back to console log for ${to}`);
  return { delivered: true, mode: 'console-fallback' };
}

module.exports = { sendConfirmationEmail };
