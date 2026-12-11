// Turns a dealer's saved dealership profile into the "company" block that
// quotations print in their header, footer and payment details.
//
// Dealership profiles come in two shapes: the one Dealer Management saves
// (companyName, logoUrl, address as an object, bankDetails) and the flat one
// the quotation editor uses (displayName, logo, address as text, bankName…).
// Both are accepted, so a dealer's quotation always shows the dealer's own
// name, logo, contact and bank details and never Techomie's.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- dealership profiles are untyped JSON
type R = Record<string, any>;

// Techomie's own details, the default on Techomie quotations.
export const TECHOMIE_COMPANY_DETAILS: Record<string, string> = {
  displayName: "Techomie Smart Devices",
  legalName: "Techomie Smart Devices Private Limited",
  brandName: "Techomie",
  tagline: "Smart Homes • Security • Automation • Gate Automation",
  phone: "07598883121",
  whatsapp: "07598883121",
  email: "info.techomie@gmail.com",
  website: "https://www.techomie.com/",
  address: "356/2, Church Rd, Sri Murugan Nagar, Phase II, Cheran ma Nagar",
  city: "Coimbatore",
  state: "Tamil Nadu",
  pincode: "641048",
  country: "India",
  gstin: "33GIMPP4721H1Z2",
  bankAccountName: "Techomie Smart Devices",
  bankName: "Bank of India",
  bankAccountNumber: "824320110000389",
  bankIfsc: "BKID0008243",
  bankBranch: "Peelamedu, Coimbatore",
  accountType: "Current Account",
  upiId: "7598883121@ybl",
};

const text = (...values: unknown[]) => {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number") return String(v);
  }
  return "";
};

const json = (v: unknown): R => {
  try {
    const x = typeof v === "string" ? JSON.parse(v) : v;
    return x && typeof x === "object" ? x : {};
  } catch {
    return {};
  }
};

// A dealer user's dealership profile: the one saved in Dealer Management or
// the dealer's settings (permissions.dealership), else what the dealer gave
// when registering (notification_preferences: dealership name, contact, city).
export function dealershipOf(user: R | null | undefined): R {
  const perms = json(user?.permissions), notif = json(user?.notificationPreferences ?? user?.notification_preferences);
  const saved = perms.dealership ?? notif.dealership;
  const base: R = typeof saved === "string" ? { companyName: saved } : saved && typeof saved === "object" ? saved : {};
  return {
    ...(notif.contactPerson ? { contactPerson: notif.contactPerson } : {}),
    ...(notif.city ? { city: notif.city } : {}),
    ...base,
  };
}

export function dealerCompanyDetails(dealership: R | string | null | undefined, user: R = {}): R {
  const d: R = typeof dealership === "string" ? { companyName: dealership } : dealership && typeof dealership === "object" ? dealership : {};
  const addr: R = d.address && typeof d.address === "object" ? d.address : {};
  const bank: R = d.bankDetails && typeof d.bankDetails === "object" ? d.bankDetails : {};
  const displayName = text(d.companyName, d.displayName, d.legalName, user.name, "Dealership");
  return {
    dealer: true,
    displayName,
    legalName: text(d.legalName, displayName),
    brandName: text(d.brandName && d.brandName !== "Dealership" ? d.brandName : "", displayName),
    tagline: text(d.tagline),
    logo: text(d.logoUrl, d.logo),
    contactPerson: text(d.contactPerson, user.name),
    phone: text(d.phone, user.phone),
    whatsapp: text(d.whatsapp, d.phone, user.phone),
    email: text(d.email, user.email),
    website: text(d.website),
    address: text(typeof d.address === "string" ? d.address : "", addr.street, addr.line1),
    city: text(addr.city, d.city),
    state: text(addr.state, d.state),
    pincode: text(addr.pincode, d.pincode),
    country: text(d.country, "India"),
    gstin: text(d.gstin),
    pan: text(d.pan),
    bankAccountName: text(bank.accountName, d.bankAccountName, displayName),
    bankName: text(bank.bankName, d.bankName),
    bankAccountNumber: text(bank.accountNumber, d.bankAccountNumber, d.accountNumber),
    bankIfsc: text(bank.ifsc, d.bankIfsc, d.ifsc),
    bankBranch: text(bank.branch, d.bankBranch, d.branch),
    accountType: text(bank.accountType, d.accountType, "Current Account"),
    upiId: text(bank.upiId, d.upiId),
  };
}

// Replaces the word "Techomie" in free text (warranty, terms, scope) with the
// dealer's own brand, so a dealer's copy does not read as a Techomie offer.
export function rebrandText(value: unknown, brand: string): unknown {
  if (typeof value === "string") return value.replace(/Techomie Smart Devices( Private Limited| Pvt\.? Ltd\.?)?/gi, brand).replace(/\bTechomie\b/gi, brand);
  if (Array.isArray(value)) return value.map((v) => rebrandText(v, brand));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rebrandText(v, brand)]));
  return value;
}

// The company block for a dealer's quotation that has none of its own yet.
// Details the dealer already typed on this quotation are kept; Techomie's
// defaults are replaced by the dealer's profile.
export function ensureDealerCompany(current: R | null | undefined, dealership: R | string | null | undefined, user: R = {}): R {
  if (current?.dealer) return current;
  const mine = dealerCompanyDetails(dealership, user);
  for (const [key, value] of Object.entries(current || {})) {
    if (!(key in mine) || typeof value !== "string" || !value.trim()) continue;
    if (value === TECHOMIE_COMPANY_DETAILS[key] || /techomie/i.test(value)) continue;
    if (key === "displayName" && value === user.name && mine.displayName !== "Dealership") continue;
    mine[key] = value;
  }
  return mine;
}
