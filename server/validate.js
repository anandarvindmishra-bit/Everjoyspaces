// Cleans and checks an enquiry. Returns { value } or { errors }, keyed by field name.
const HOME_TYPES = ["1BHK", "2BHK", "3BHK", "Other"];

const line = (v, max) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
const text = (v, max) =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) : "";

export function validateEnquiry(input) {
  const body = input && typeof input === "object" ? input : {};
  const value = {
    name: line(body.name, 100),
    phone: line(body.phone, 20),
    email: line(body.email, 200),
    homeType: HOME_TYPES.includes(body.homeType) ? body.homeType : "Other",
    location: line(body.location, 200),
    budget: line(body.budget, 60),
    message: text(body.message, 2000),
  };
  const errors = {};
  if (value.name.length < 2) errors.name = "Enter your name.";
  const digits = value.phone.replace(/\D/g, "");
  if (!/^[+\d][\d\s().-]*$/.test(value.phone) || digits.length < 10 || digits.length > 15) {
    errors.phone = "Enter a full phone number, with at least 10 digits.";
  }
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
    errors.email = "Check the email address. It should look like name@example.com.";
  }
  return Object.keys(errors).length ? { errors } : { value };
}
