import { QuotationWorkspaceRoute } from "../../../quotations-module";

export default async function EditQuotationPage(props: {
  params: Promise<{ quotationId: string }>;
}) {
  const { quotationId } = await props.params;
  return <QuotationWorkspaceRoute quotationId={Number(quotationId)} mode="edit" />;
}
