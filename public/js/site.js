const $ = (id) => document.getElementById(id);
const WHATSAPP = "https://wa.me/918169779063";

/* Menu on small screens */
const menuBtn = document.querySelector(".menu-btn");
const nav = $("nav");
const setMenu = (open) => {
  nav.classList.toggle("open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.textContent = open ? "Close" : "Menu";
};
menuBtn.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && nav.classList.contains("open")) { setMenu(false); menuBtn.focus(); }
});

/* Drawing to finished room */
const compare = $("compare");
const range = $("compare-range");
compare.classList.add("intro");
range.addEventListener("input", () => {
  compare.classList.remove("intro");
  compare.style.setProperty("--x", range.value + "%");
});

/* A package button fills in the home type on the form */
document.querySelectorAll("[data-home]").forEach((a) => {
  a.addEventListener("click", () => {
    document.querySelector(`input[name=homeType][value="${a.dataset.home}"]`).checked = true;
  });
});

/* Contact form */
const form = $("enquiry");
const submit = form.querySelector("button[type=submit]");
const formError = $("form-error");
const sent = $("sent");
const isPreview = document.documentElement.hasAttribute("data-preview");

const checks = {
  name: (v) => (v.length < 2 ? "Enter your name." : ""),
  phone: (v) => {
    const digits = v.replace(/\D/g, "");
    if (!digits) return "Enter a phone number we can reach you on.";
    const ok = /^[+\d][\d\s().-]*$/.test(v) && digits.length >= 10 && digits.length <= 15;
    return ok ? "" : "Enter a full phone number, with at least 10 digits.";
  },
  email: (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Check the email address. It should look like name@example.com."),
};

function showError(field, message) {
  const input = $(field);
  $(field + "-err").textContent = message;
  if (message) {
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", field + "-err");
  } else {
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }
}

function showErrors(errors) {
  let first;
  for (const field of Object.keys(checks)) {
    showError(field, errors[field] || "");
    if (errors[field] && !first) first = field;
  }
  if (first) $(first).focus();
  return Boolean(first);
}

for (const field of Object.keys(checks)) {
  $(field).addEventListener("input", () => {
    if ($(field).hasAttribute("aria-invalid")) showError(field, checks[field]($(field).value.trim()));
  });
}

function whatsappLink(d) {
  const lines = [`Hi Everjoy Spaces, I'm ${d.name}. I'd like a quote for my home (${d.homeType}).`];
  if (d.location) lines.push(`Building and area: ${d.location}`);
  if (d.budget) lines.push(`Budget: ${d.budget}`);
  if (d.message) lines.push(d.message);
  lines.push("Here is my floor plan:");
  return `${WHATSAPP}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function showSent(title, text, data) {
  $("sent-title").textContent = title;
  $("sent-text").textContent = text;
  $("sent-wa").href = whatsappLink(data);
  form.hidden = true;
  sent.hidden = false;
  sent.focus();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  formError.hidden = true;
  const data = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
  const errors = {};
  for (const [field, check] of Object.entries(checks)) {
    const message = check(data[field]);
    if (message) errors[field] = message;
  }
  if (showErrors(errors)) return;

  if (isPreview) {
    showSent("The form works", "This is a preview, so nothing was sent or saved. On your live site, this enquiry goes to your inbox.", data);
    return;
  }

  submit.disabled = true;
  submit.textContent = "Sending…";
  try {
    const res = await fetch(form.getAttribute("action"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      showSent("Enquiry sent", `Thank you, ${data.name}. We have your details and will contact you on ${data.phone}.`, data);
      form.reset();
    } else if (body.errors && showErrors(body.errors)) {
      // The messages are next to the fields.
    } else {
      throw new Error(body.error || "");
    }
  } catch (err) {
    const reason = err instanceof TypeError ? "" : err.message;
    formError.textContent = reason || "Your enquiry was not sent. Check your connection and try again, or WhatsApp us on +91 8169779063.";
    formError.hidden = false;
  } finally {
    submit.disabled = false;
    submit.textContent = "Send enquiry";
  }
});

$("again").addEventListener("click", () => {
  sent.hidden = true;
  form.hidden = false;
  $("name").focus();
});

/* WhatsApp chat: the button opens a small chat box; sending opens WhatsApp with the visitor's message. */
{
  const WA = "https://wa.me/918169779063";
  const box = $("wa-box");
  const btn = $("wa-btn");
  const text = $("wa-text");
  const send = $("wa-send");
  const link = () => `${WA}?text=${encodeURIComponent(text.value.trim() || "Hi Everjoy Spaces, I have a query.")}`;
  const setOpen = (open) => {
    box.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) text.focus();
    else btn.focus();
  };
  send.href = link();
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    setOpen(box.hidden);
  });
  $("wa-close").addEventListener("click", () => setOpen(false));
  text.addEventListener("input", () => (send.href = link()));
  text.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send.click();
    }
  });
  send.addEventListener("click", () => setTimeout(() => { text.value = ""; send.href = link(); }, 0));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !box.hidden) setOpen(false);
  });
}
