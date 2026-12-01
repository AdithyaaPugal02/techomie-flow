import { QuotationWorkspaceRoute } from "../../../quotations-module";

export default async function PreviewQuotationPage(props: {
  params: Promise<{ quotationId: string }>;
}) {
  const { quotationId } = await props.params;
  return <QuotationWorkspaceRoute quotationId={Number(quotationId)} mode="preview" />;
}
