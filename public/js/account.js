// Sign-up and sign-in forms.
const $ = (id) => document.getElementById(id);

document.querySelectorAll("[data-show]").forEach((b) => {
  b.addEventListener("click", () => {
    const input = $(b.dataset.show);
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    b.textContent = show ? "Hide" : "Show";
  });
});

function showErrors(form, errors) {
  let first;
  form.querySelectorAll(".err").forEach((p) => {
    const field = p.id.replace(/-err$/, "");
    const input = form.querySelector(`[name="${field}"]`) || $(field);
    const group = input?.type === "radio" ? input.closest("fieldset") : null;
    const msg = errors[field] || "";
    p.textContent = msg;
    if (!input) return;
    const target = group || input;
    if (msg) {
      target.setAttribute("aria-invalid", "true");
      target.setAttribute("aria-describedby", p.id);
      first ||= input;
    } else {
      target.removeAttribute("aria-invalid");
    }
  });
  first?.focus();
  return Boolean(first);
}

function wire(form, url, check, done) {
  const submit = form.querySelector("[type=submit]");
  const label = submit.textContent;
  const formError = $("form-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    formError.hidden = true;
    const data = Object.fromEntries(new FormData(form));
    for (const k of Object.keys(data)) if (k !== "password") data[k] = data[k].trim();
    if (showErrors(form, check(data))) return;
    submit.disabled = true;
    submit.textContent = "Just a moment…";
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Everjoy": "1" }, body: JSON.stringify(data) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return done();
      if (body.errors && showErrors(form, body.errors)) return;
      formError.textContent = body.error || "That didn't work. Try again, or WhatsApp us on +91 8169779063.";
      formError.hidden = false;
    } catch {
      formError.textContent = "You seem to be offline. Check your connection and try again.";
      formError.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
}

const next = () => location.replace("/portal");

if ($("signup")) {
  wire($("signup"), "/api/auth/signup", (d) => {
    const errors = {};
    if (d.name.length < 2) errors.name = "Enter your name.";
    const digits = d.phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) errors.phone = "Enter a full mobile number, with at least 10 digits.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) errors.email = "Enter your email ID, like name@example.com.";
    if (d.location.length < 2) errors.location = "Enter your location, like the area and city.";
    if (!d.interest) errors.interest = "Choose what you're interested in.";
    if (d.password.length < 8) errors.password = "Use at least 8 characters.";
    return errors;
  }, () => location.replace("/portal#flat"));
}

if ($("login")) {
  wire($("login"), "/api/auth/login", (d) => {
    const errors = {};
    if (!d.login) errors.login = "Enter your email ID or mobile number.";
    if (!d.password) errors.password = "Enter your password.";
    return errors;
  }, next);
}
