/** Where the tests find the site. The build is made for one address, so both read the same variable. */
export const SITE = new URL(
  `${process.env.PAGES_BASE_URL || "http://localhost:4173/FairBuddy"}/`,
);
