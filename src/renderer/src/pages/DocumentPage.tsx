import { Document } from "@/components/Document";
import { PageHeader } from "@/components/PageHeader";
import { BackLink } from "@/components/ui/BackLink";
import { pageOf, type DocumentKey } from "@/lib/documents";

/** One of the two pages of the app, as a page of its own: the Terms of Service or the Privacy
 * Policy, read again from Settings. */
export function DocumentPage({ document }: { document: DocumentKey }) {
  const page = pageOf(document);
  return (
    <div className="max-w-[760px]">
      <BackLink to={{ kind: "settings" }}>Settings</BackLink>
      <PageHeader title={page.title} description="The same page as on GitHub, read from the repository." />
      <div className="mt-6">
        <Document page={page} title={false} />
      </div>
    </div>
  );
}
