/**
 * Single source of truth for company identity.
 *
 * Before the KHASEMEL rebrand these values were copy-pasted across the site —
 * the email lived in five files, the phone number in four — which is exactly
 * why renaming the company touched fifty-one places. Everything that is a
 * *fact about the company* rather than *prose* belongs here, so the next
 * change is one edit instead of a grep.
 *
 * Deliberately NOT here: the site origin. That lives in `astro.config.mjs`
 * as `site:` and reaches components via `Astro.site`, so duplicating it would
 * reintroduce the problem this file exists to solve. `public/robots.txt` is
 * static and must be hand-edited to match.
 */

export const company = {
  /** Registered legal name. Use in schema.org, the footer imprint, and legal copy. */
  legalName: 'KHASEMEL Developers Limited',
  /** Display name for running prose and page titles. */
  name: 'KHASEMEL Developers',
  /** Bare brand word, for tight spaces like the header lockup. */
  shortName: 'KHASEMEL',
  /** Descriptor under the wordmark. */
  descriptor: 'Developers Limited',
  /**
   * Four-character register code shown in the running heads on every page
   * (e.g. "KDL · P.00"). Kept to four characters because the RunningHead
   * layout is built around that width.
   */
  code: 'KDL',

  email: 'enquiries@khasemeldevelopers.com',

  phone: {
    /** E.164, for tel: and wa.me links. No spaces or punctuation. */
    e164: '+233500903792',
    /** Human-readable, for display. */
    display: '+233 500 903 792',
    /** wa.me wants the number without the leading '+'. */
    whatsapp: '233500903792',
  },

  address: {
    street: 'Apolonia',
    locality: 'Accra',
    region: 'Greater Accra',
    country: 'GH',
    /** Pre-split for the two-line <address> blocks in the footer and contact page. */
    lines: ['Apolonia', 'Greater Accra, Ghana'],
  },

  /** Mon–Fri 09:00–17:00, mirrored into schema.org openingHoursSpecification. */
  hours: {
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    opens: '09:00',
    closes: '17:00',
  },
} as const;
