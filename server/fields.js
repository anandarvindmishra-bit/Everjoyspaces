// Cleans form input against a list of rules. Unknown keys are dropped.
const oneLine = (v) => String(v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
const multiLine = (v) => String(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();

export const rules = {
  text: (max) => (v) => (typeof v === "string" || typeof v === "number" ? { value: oneLine(v).slice(0, max) } : { value: "" }),
  long: (max) => (v) => (typeof v === "string" ? { value: multiLine(v).slice(0, max) } : { value: "" }),
  oneOf: (list, fallback = "") => (v) => ({ value: list.includes(v) ? v : fallback }),
  int: (min, max, message) => (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? { value: n } : { error: message };
  },
  number: (min, max, message) => (v) => {
    if (v === "" || v == null) return { value: null };
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? { value: n } : { error: message };
  },
  money: (message = "Enter an amount in rupees, using numbers only.") => (v) => {
    if (v === "" || v == null) return { value: null };
    const n = Math.round(Number(String(v).replace(/[,\s₹]/g, "")));
    return Number.isFinite(n) && n >= 0 && n <= 1e10 ? { value: n } : { error: message };
  },
  pincode: (v) => {
    const s = oneLine(v ?? "");
    return !s || /^\d{6}$/.test(s) ? { value: s } : { error: "Enter a 6-digit PIN code." };
  },
  date: (v) => {
    const s = oneLine(v ?? "");
    return !s || /^\d{4}-\d{2}-\d{2}$/.test(s) ? { value: s } : { error: "Choose a date." };
  },
  https: (message) => (v) => {
    const s = oneLine(v ?? "");
    if (!s) return { value: "" };
    try {
      const u = new URL(s);
      if (u.protocol === "https:" && s.length <= 500) return { value: u.href };
    } catch {}
    return { error: message };
  },
};

export function clean(body, spec, { partial = false } = {}) {
  const src = body && typeof body === "object" ? body : {};
  const value = {};
  const errors = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (partial && !(key in src)) continue;
    const r = rule(src[key]);
    if (r.error) errors[key] = r.error;
    else value[key] = r.value;
  }
  return Object.keys(errors).length ? { errors } : { value };
}

export const INTERESTS = ["Residential", "Commercial", "Property Purchase"];
export const PROPERTY_TYPES = {
  Residential: ["1BHK", "2BHK", "3BHK", "4BHK", "Villa", "Other"],
  Commercial: ["Office", "Shop", "Showroom", "Restaurant", "Clinic", "Other"],
  "Property Purchase": ["1BHK", "2BHK", "3BHK", "4BHK", "Villa", "Plot", "Office", "Shop", "Other"],
};
export const HOME_TYPES = [...new Set(Object.values(PROPERTY_TYPES).flat())];
export const POSSESSION = ["Ready to move in", "Under construction", "Living there now"];

export const projectRules = {
  flat: {
    interest: rules.oneOf(INTERESTS, "Residential"),
    home_type: rules.oneOf(HOME_TYPES, "Other"),
    carpet_area: rules.text(20),
    floor: rules.text(20),
    bedrooms: rules.text(10),
    bathrooms: rules.text(10),
    possession: rules.oneOf(POSSESSION),
    budget: rules.text(60),
    move_in: rules.date,
    style: rules.text(200),
    requirements: rules.long(4000),
  },
  address: {
    flat_no: rules.text(60),
    building: rules.text(120),
    street: rules.text(160),
    area: rules.text(120),
    city: rules.text(80),
    pincode: rules.pincode,
    landmark: rules.text(160),
  },
  location: {
    map_link: rules.https("Paste a full Google Maps link, starting with https://"),
    lat: rules.number(-90, 90, "Latitude must be between -90 and 90."),
    lng: rules.number(-180, 180, "Longitude must be between -180 and 180."),
  },
};
