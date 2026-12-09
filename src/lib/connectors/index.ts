import "server-only";
import { decryptSecret } from "@/lib/security/secrets";
import {
  createAmazonConnectConnector,
  type AmazonConnectConfig,
  type AmazonConnectSecret,
} from "./amazon-connect";
import {
  createGenesysConnector,
  type GenesysConfig,
  type GenesysSecret,
} from "./genesys-cloud";
import type { Connector, ConnectorKind } from "./types";

export * from "./types";

export function buildConnector(
  kind: ConnectorKind,
  config: unknown,
  secret: unknown,
): Connector {
  if (kind === "amazon_connect")
    return createAmazonConnectConnector(
      config as AmazonConnectConfig,
      secret as AmazonConnectSecret,
    );
  return createGenesysConnector(
    config as GenesysConfig,
    secret as GenesysSecret,
  );
}

/** Builds the connector for a stored connection row (decrypting its credentials). */
export function connectorFor(row: {
  org_id: string;
  kind: string;
  config: unknown;
  secret_ciphertext: string;
}): Connector {
  const secret = JSON.parse(decryptSecret(row.secret_ciphertext, row.org_id));
  return buildConnector(row.kind as ConnectorKind, row.config, secret);
}

export const CONNECTOR_LABELS: Record<ConnectorKind, string> = {
  amazon_connect: "Amazon Connect",
  genesys_cloud: "Genesys Cloud",
};
