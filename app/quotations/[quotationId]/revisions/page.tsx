import { QuotationWorkspaceRoute } from "../../../quotations-module";

export default async function QuotationRevisionsPage(props: {
  params: Promise<{ quotationId: string }>;
}) {
  const { quotationId } = await props.params;
  return <QuotationWorkspaceRoute quotationId={Number(quotationId)} mode="revisions" />;
}
