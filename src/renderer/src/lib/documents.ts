import PRIVACY_POLICY_TEXT from "../../../../PRIVACY_POLICY.md?raw";
import TERMS_OF_SERVICE_TEXT from "../../../../TERMS_OF_SERVICE.md?raw";

/** Where the project is published. */
export const PROJECT = "https://github.com/tamthaihoangminh/dlss-mate";

export type DocumentKey = "terms" | "privacy";

export interface Page {
  key: DocumentKey;
  title: string;
  /** The file in the repository, which is what the app reads: the page in the app is the page on
   * GitHub, and it is read without the network. */
  file: string;
  text: string;
}

export const TERMS_OF_SERVICE: Page = {
  key: "terms",
  title: "Terms of Service",
  file: "TERMS_OF_SERVICE.md",
  text: TERMS_OF_SERVICE_TEXT,
};

export const PRIVACY_POLICY: Page = {
  key: "privacy",
  title: "Privacy Policy",
  file: "PRIVACY_POLICY.md",
  text: PRIVACY_POLICY_TEXT,
};

export const PAGES: readonly Page[] = [TERMS_OF_SERVICE, PRIVACY_POLICY];

export function pageOf(key: DocumentKey): Page {
  return PAGES.find((page) => page.key === key) ?? TERMS_OF_SERVICE;
}

/** Where a link in a page leads. A link to a file of the repository goes to that file on GitHub. */
export function addressOf(href: string): string {
  return /^https:\/\//.test(href) ? href : `${PROJECT}/blob/main/${href}`;
}

/** The page as GitHub shows it, for leaving the app. */
export function addressOfPage(page: Page): string {
  return `${PROJECT}/blob/main/${page.file}`;
}
