import { SecurityPage, securityMetadata } from "@/components/marketing/security-page";

export const metadata = securityMetadata("en");

export default function Page() {
  return <SecurityPage locale="en" />;
}
