import { SecurityPage, securityMetadata } from "@/components/marketing/security-page";

export const metadata = securityMetadata("sw");

export default function Page() {
  return <SecurityPage locale="sw" />;
}
