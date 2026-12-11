import type { Metadata } from "next";
import DealerSharedQuote from "../../../dealer-shared-quote";

export const metadata: Metadata = {
  title: "Shared quotation · Techomie",
  robots: { index: false, follow: false },
};

export default async function SharedQuotationPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <DealerSharedQuote token={decodeURIComponent(token)} />;
}
