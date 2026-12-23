import nodemailer from "nodemailer";

// Returns a function that emails one enquiry, or null when SMTP is not set up.
export function createMailer(env) {
  if (!env.SMTP_HOST) return null;
  const port = Number(env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  const from = env.MAIL_FROM || env.SMTP_USER;
  const to = env.NOTIFY_TO || "hello@everjoyspaces.com";
  const send = (id, e) =>
    transport.sendMail({
      from,
      to,
      replyTo: e.email || undefined,
      subject: `New enquiry ${id}: ${e.name}, ${e.homeType}`,
      text: [
        `Name: ${e.name}`,
        `Phone: ${e.phone}`,
        `Email: ${e.email || "not given"}`,
        `Home type: ${e.homeType}`,
        `Building and area: ${e.location || "not given"}`,
        `Budget: ${e.budget || "not given"}`,
        "",
        e.message || "No message.",
      ].join("\n"),
    });
  return send;
}

// Sends the team a short alert, such as a new account or a customer's instruction.
export function createNotifier(env) {
  if (!env.SMTP_HOST) return () => {};
  const port = Number(env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return (subject, lines) =>
    transport
      .sendMail({ from: env.MAIL_FROM || env.SMTP_USER, to: env.NOTIFY_TO || "hello@everjoyspaces.com", subject, text: lines.filter((l) => l != null).join("\n") })
      .catch((err) => console.error(`Alert "${subject}" was not emailed:`, err.message));
}
