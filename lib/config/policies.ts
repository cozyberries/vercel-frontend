/**
 * Facts the Privacy Policy (`/privacy`) and Terms of Service (`/terms`) print.
 * Change a rule here, bump `POLICIES_LAST_UPDATED`, and both pages follow.
 *
 * These two URLs are registered on the Google Auth Platform branding page
 * (OAuth consent screen). Moving either page means updating it there too.
 */
export const PRIVACY_PATH = "/privacy";
export const TERMS_PATH = "/terms";

/** Shown at the top of both pages. Update whenever the wording changes. */
export const POLICIES_LAST_UPDATED = "6 December 2026";

/** Days after delivery within which a customer can ask for a return or exchange. */
export const RETURN_WINDOW_DAYS = 7;

/** Working days we take to send a refund once it is approved. */
export const REFUND_WORKING_DAYS = 7;

/** Printed on the product page too ("Ships in 2–4 days"); keep them the same. */
export const DISPATCH_ESTIMATE = "2–4 days";
