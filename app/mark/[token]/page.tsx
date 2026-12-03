import type { Metadata } from "next";
import ClientIconMarker from "../../client-icon-marker";

export const metadata: Metadata = {
  title: "Choose your switch icons · Techomie",
  robots: { index: false, follow: false },
};

export default async function MarkIconsPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <ClientIconMarker token={decodeURIComponent(token)} />;
}
