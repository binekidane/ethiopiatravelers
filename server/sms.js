// sms.js — sends a text message.
//
// Choose a provider in server/.env with SMS_PROVIDER:
//   console        (default) nothing is sent; the message is printed in the server window.
//                  Perfect for testing on your own computer.
//   twilio         needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (a number or sender ID)
//   africastalking needs AT_USERNAME, AT_API_KEY (and optionally AT_SENDER_ID)
// Both real providers are plain web requests (no extra packages).
async function sendSms(to, text) {
  const provider = (process.env.SMS_PROVIDER || 'console').toLowerCase();

  if (provider === 'console') {
    console.log(`\n[SMS not sent — SMS_PROVIDER is "console"]\nTo: ${to}\n${text}\n`);
    return { sent: false };
  }

  if (provider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_FROM;
    if (!sid || !token || !from) throw new Error('Twilio is not fully configured.');
    const base = process.env.SMS_API_BASE || 'https://api.twilio.com';
    const body = new URLSearchParams({ To: to, From: from, Body: text });
    const res = await fetch(`${base}/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (!res.ok) throw new Error('Twilio rejected the message: ' + res.status + ' ' + (await res.text()).slice(0, 200));
    return { sent: true };
  }

  if (provider === 'africastalking') {
    const username = process.env.AT_USERNAME, apiKey = process.env.AT_API_KEY;
    if (!username || !apiKey) throw new Error("Africa's Talking is not fully configured.");
    const base = process.env.SMS_API_BASE || (username === 'sandbox' ? 'https://api.sandbox.africastalking.com' : 'https://api.africastalking.com');
    const body = new URLSearchParams({ username, to, message: text });
    if (process.env.AT_SENDER_ID) body.set('from', process.env.AT_SENDER_ID);
    const res = await fetch(`${base}/version1/messaging`, {
      method: 'POST',
      headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (!res.ok) throw new Error("Africa's Talking rejected the message: " + res.status + ' ' + (await res.text()).slice(0, 200));
    return { sent: true };
  }

  throw new Error(`Unknown SMS_PROVIDER "${provider}".`);
}
module.exports = { sendSms };
