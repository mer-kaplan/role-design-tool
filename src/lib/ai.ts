import 'server-only';
import { createAnthropic, type AnthropicProvider } from '@ai-sdk/anthropic';
import { serverEnv } from '@/lib/env';

/**
 * The LLM provider, wrapped behind a thin interface so it can be swapped
 * (build spec section 2: "Wrapped behind an interface so the provider can be
 * swapped").
 *
 * Everything in this file is server-only. The API key is read here and nowhere
 * else, and `server-only` makes the build fail if this module is ever pulled
 * into client code.
 *
 * The provider is built lazily on first use rather than at module load. Next.js
 * imports route modules during the build to collect page data, and reading a
 * required env var at module scope would fail the build on any machine that
 * doesn't have production secrets present.
 */

let provider: AnthropicProvider | null = null;

function getProvider(): AnthropicProvider {
  if (!provider) {
    provider = createAnthropic({ apiKey: serverEnv.anthropicApiKey });
  }
  return provider;
}

/** Model for the live interview: needs quality plus speed. */
export function chatModel() {
  return getProvider()(serverEnv.chatModel);
}

/** Model for the one-shot Role Brief synthesis: quality over speed. */
export function briefModel() {
  return getProvider()(serverEnv.briefModel);
}

/** Cheap model for the background "is this section covered yet?" check. */
export function classifierModel() {
  return getProvider()(serverEnv.classifierModel);
}
