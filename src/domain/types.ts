export type Invoice = {
  id: string;
  tenant_id: string;
  tenant: string;
  address: string;
  period: string; // YYYY-MM
  amount: number;
  issued_at: string; // YYYY-MM-DD
  due_at: string; // YYYY-MM-DD
};

export type Payment = {
  id: string;
  booked_at: string; // YYYY-MM-DD
  amount: number;
  reference: string;
  invoice_id: string | null;
};

export type Tenant = {
  id: string;
  name: string;
  address: string;
  rent: number;
};

/** How a payment was tied to a tenant. Kept so a human can audit every match. */
export type MatchMethod =
  | "invoice_ref" // reference contains a known invoice id
  | "name" // reference names exactly one tenant
  | "name_balance" // name fits several tenants, but only one of them was missing money for that period
  | "manual"; // a person decided

export type Match = {
  paymentId: string;
  tenantId: string;
  method: MatchMethod;
};

export type UnmatchedReason =
  | "no_identity" // no invoice id, no name: e.g. "rent", "2026-02 rent", ""
  | "ambiguous_name" // a name that fits more than one tenant
  | "no_candidate"; // nothing about it fits any tenant

export type Unmatched = {
  payment: Payment;
  reason: UnmatchedReason;
  /** Tenant ids that could have sent it, before looking at who owes money. */
  candidates: string[];
};

/** A human decision about a payment the matcher could not place. tenantId null = not rent. */
export type PaymentResolution = { paymentId: string; tenantId: string | null };

/** A human decision about a suspected duplicate invoice. */
export type InvoiceReview = { invoiceId: string; verdict: "duplicate" | "valid" };
