/**
 * Central AI configuration for LexPilot AI.
 *
 * Credentials (AI_INTEGRATIONS_OPENAI_API_KEY and AI_INTEGRATIONS_OPENAI_BASE_URL)
 * are managed by Replit AI Integrations and stay exclusively on the server.
 *
 * Override the active model at any time by setting the LEXPILOT_OPENAI_MODEL
 * environment variable to one of the supported models below.
 */

export const SUPPORTED_OPENAI_MODELS = [
  "gpt-6.1-sol",
  "gpt-6-astra",
  "gpt-6.1-terra",
  "gpt-6-sol",
  "gpt-6-luna",
] as const;

export type SupportedOpenAIModel = (typeof SUPPORTED_OPENAI_MODELS)[number];

export const DEFAULT_OPENAI_MODEL: SupportedOpenAIModel = "gpt-6.1-sol";

export function getConfiguredOpenAIModel(): string {
  const configured = process.env.LEXPILOT_OPENAI_MODEL?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  return DEFAULT_OPENAI_MODEL;
}

export const AI_MAX_COMPLETION_TOKENS = 8192;
