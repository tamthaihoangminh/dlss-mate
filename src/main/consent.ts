import type { RequestName } from "@shared/channels";
import { PAGES_VERSION } from "@shared/pages";
import { AppError } from "./core/errors";

/** What the app does for a person who has not agreed to the Terms of Service and the Privacy
 * Policy as they are now: read what it saved, take the agreement, and open a link. Nothing else,
 * so that no game folder is looked at and nothing is downloaded before the agreement.
 *
 * The page keeps to this on its own, and shows nothing but the consent screen. This rule is the
 * promise kept by the main process, which does not depend on the page keeping to anything. */
export const BEFORE_AGREEMENT: readonly RequestName[] = ["app/getState", "app/acceptTerms", "app/openExternal"];

/** Lets a request through only when it is one of those, or when the pages were agreed to as they
 * are now. Throws otherwise, in a sentence for the user. */
export function requireAgreement(name: RequestName, agreed: string | null): void {
  if (BEFORE_AGREEMENT.includes(name) || agreed === PAGES_VERSION) return;
  throw new AppError("consent-needed", "DLSS Mate does nothing else until the Terms of Service and the Privacy Policy are agreed to.");
}
