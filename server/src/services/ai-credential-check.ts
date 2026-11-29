import type { AiConnectionMetadata } from "@paperclipai/shared";
import { HttpError } from "../errors.js";
import { probeAiAccountIdentity } from "./ai-account-identity.js";
import { validateAiApiKey } from "./ai-api-key-test.js";

/**
 * Whether a stored AI credential still signs in, asked of the provider without
 * running a model (bugs 106, 107).
 *
 * - `valid`: the provider accepted the credential.
 * - `invalid`: the provider rejected it (401, or a rejected API key).
 * - `unknown`: the check could not say: no check for this method, a network
 *   error, a rate limit, an unexpected answer.
 *
 * A Claude subscription asks Anthropic's OAuth profile endpoint. A `claude
 * setup-token` credential has only the `user:inference` scope, so that endpoint
 * answers 403 for a token it has authenticated: 403 counts as valid, 401 as
 * invalid (doc/connections/AI-CONNECTIONS.md, local-ai-credentials.ts). An API
 * key asks the provider's model list, as saving one does. Each request has a
 * 15-second deadline.
 */
export type AiCredentialCheck = {
  outcome: "valid" | "invalid" | "unknown";
  /** A short code for logs and the activity record; never provider text. */
  code: string;
  /** A fixed message for the person checking. */
  message: string;
};

export function aiCredentialCheckSupported(metadata: AiConnectionMetadata): boolean {
  if (metadata.routing) return false;
  if (metadata.method === "subscription") return metadata.provider === "anthropic";
  return metadata.method === "api_key" && metadata.provider !== "github";
}

export async function checkAiCredential(
  metadata: AiConnectionMetadata,
  credential: string,
  request: typeof fetch = fetch,
): Promise<AiCredentialCheck> {
  if (!aiCredentialCheckSupported(metadata)) {
    return { outcome: "unknown", code: "unsupported", message: "This sign-in method can't be checked. Reconnect it instead." };
  }
  if (metadata.method === "subscription") {
    const observation = await probeAiAccountIdentity(metadata, credential, request);
    if (observation.status === "available" || observation.errorCode === "permission_denied") {
      return { outcome: "valid", code: observation.errorCode ?? "ok", message: "The provider accepted this sign-in." };
    }
    if (observation.errorCode === "authentication_required") {
      return { outcome: "invalid", code: "authentication_required", message: "The provider rejected this sign-in. Reconnect the account." };
    }
    return {
      outcome: "unknown",
      code: observation.errorCode ?? "provider_unavailable",
      message: observation.errorCode === "rate_limited"
        ? "The provider limited this check. Try again later."
        : "Could not reach the provider to check this sign-in. Try again later.",
    };
  }
  try {
    await validateAiApiKey(metadata.provider, credential, request);
    return { outcome: "valid", code: "ok", message: "The provider accepted this API key." };
  } catch (error) {
    const code = error instanceof HttpError ? (error.details as { code?: unknown } | undefined)?.code : undefined;
    if (code === "ai_connection_api_key_rejected") {
      return { outcome: "invalid", code: "api_key_rejected", message: "The provider rejected this API key. Reconnect the account." };
    }
    return { outcome: "unknown", code: "provider_unavailable", message: "Could not reach the provider to check this API key. Try again later." };
  }
}
