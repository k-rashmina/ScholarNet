import nodemailer from 'nodemailer';

const dates = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', dateStyle: 'long', timeStyle: 'short'
});
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function confirmation(user, order) {
  const money = cents => order.currency + ' ' + (cents / 100).toFixed(2);
  const total = money(order.totalFeeCents);
  const rented = dates.format(order.orderDate);
  const due = dates.format(order.dueDate);
  const lines = order.items.map(item => ({
    title: item.title, format: item.format, quantity: item.quantity,
    subtotal: money(item.quantity * item.unitFeeCents)
  }));
  const text = [
    'ScholarNet | Rental confirmed', 'Hello ' + user.name + ',', 'Order ID: ' + order.id,
    'Rental date: ' + rented, 'Due date: ' + due, 'All times in Sri Lanka.', '',
    ...lines.map(item => [item.title, item.format, 'Qty ' + item.quantity, item.subtotal].join(' | ')),
    '', 'Total rental fee: ' + total, 'This is a mock checkout. No payment was taken.'
  ].join('\n');

  const rows = lines.map(item => `<tr>
    <td style="padding:12px 0"><strong>${escape(item.title)}</strong><br>${escape(item.format)}</td>
    <td align="center">${item.quantity}</td><td align="right">${item.subtotal}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><body style="background:#f2f5f4;margin:0;padding:22px">
    <div style="max-width:560px;margin:auto;background:white;padding:26px;font:16px/1.5 Arial;color:#163740">
      <strong style="color:#14695e">ScholarNet</strong>
      <h1 style="font-size:26px">Rental confirmed</h1>
      <p>Hello ${escape(user.name)}, your rental is confirmed.</p>
      <p>Order ID: ${escape(order.id)}<br>Rental date: ${rented}</p>
      <div style="padding:14px;background:#e5f4ed"><strong>Due date: ${due}</strong><br>
        <small>All times in Sri Lanka.</small></div>
      <table width="100%" style="font-size:14px;margin-top:22px">
        <thead><tr><th align="left">Book and format</th><th>Qty</th><th align="right">Fee</th></tr></thead>
        <tbody>${rows}</tbody></table>
      <p style="border-top:1px solid #cbdcd6;padding-top:14px"><strong>Total rental fee: ${total}</strong></p>
      <small>This is a mock checkout. No payment was taken.</small>
    </div></body></html>`;
  return { to: { address: user.email, name: user.name },
    subject: 'ScholarNet rental confirmed | ' + order.id, text, html };
}

export function createMailer(env = process.env) {
  const host = env.SMTP_HOST?.trim() || '127.0.0.1';
  const local = ['127.0.0.1', 'localhost', '::1'].includes(host);
  const port = Number(env.SMTP_PORT || (local ? 1025 : 587));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SMTP_PORT.');
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS)) throw new Error('Set both SMTP_USER and SMTP_PASS.');
  if (!local && !env.MAIL_FROM) throw new Error('Set MAIL_FROM for the SMTP provider.');
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: !local && port !== 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    disableFileAccess: true, disableUrlAccess: true
  });
  return (user, order) => transport.sendMail({
    from: env.MAIL_FROM || 'ScholarNet <rentals@scholarnet.test>', ...confirmation(user, order)
  });
}
