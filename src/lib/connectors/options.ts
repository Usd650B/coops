/** Choices shown in the connection forms (safe to import from client components). */

/** AWS regions where Amazon Connect runs. */
export const AWS_REGIONS = [
  "af-south-1",
  "eu-west-2",
  "eu-central-1",
  "us-east-1",
  "us-west-2",
  "ca-central-1",
  "ap-south-1",
  "ap-southeast-1",
  "ap-southeast-2",
  "ap-northeast-1",
  "ap-northeast-2",
] as const;

/** Genesys Cloud regions (login.<domain> / api.<domain>). */
export const GENESYS_ENVIRONMENTS = [
  { domain: "mypurecloud.ie", label: "EMEA (Dublin)" },
  { domain: "euw2.pure.cloud", label: "EMEA (London)" },
  { domain: "mypurecloud.de", label: "EMEA (Frankfurt)" },
  { domain: "euc2.pure.cloud", label: "EMEA (Zurich)" },
  { domain: "mec1.pure.cloud", label: "Middle East (UAE)" },
  { domain: "mypurecloud.com", label: "Americas (US East)" },
  { domain: "usw2.pure.cloud", label: "Americas (US West)" },
  { domain: "cac1.pure.cloud", label: "Americas (Canada)" },
  { domain: "sae1.pure.cloud", label: "Americas (São Paulo)" },
  { domain: "aps1.pure.cloud", label: "Asia Pacific (Mumbai)" },
  { domain: "apse1.pure.cloud", label: "Asia Pacific (Singapore)" },
  { domain: "mypurecloud.com.au", label: "Asia Pacific (Sydney)" },
  { domain: "mypurecloud.jp", label: "Asia Pacific (Tokyo)" },
  { domain: "apne2.pure.cloud", label: "Asia Pacific (Seoul)" },
  { domain: "apne3.pure.cloud", label: "Asia Pacific (Osaka)" },
] as const;
