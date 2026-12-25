import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';
import { AppError, ERROR_CODES } from '@twiggy-genie/shared';
import { env } from '../config/env.js';

export class LlmConfigurationError extends AppError {
  constructor(message: string) {
    super({
      message,
      statusCode: 503,
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  }
}

export function createConfiguredLanguageModel(overrideModel?: LanguageModel): LanguageModel {
  if (overrideModel) {
    return overrideModel;
  }

  const provider = env.LLM_PROVIDER;
  const model = env.LLM_MODEL;
  const apiKey = env.LLM_API_KEY;

  if (!provider || !model || !apiKey) {
    throw new LlmConfigurationError(
      'Genie AI is not configured yet. Set LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY in the server environment.',
    );
  }

  switch (provider) {
    case 'openai': {
      const openai = createOpenAI({
        apiKey,
        ...(env.LLM_BASE_URL ? { baseURL: env.LLM_BASE_URL } : {}),
      });
      return openai(model);
    }

    case 'anthropic': {
      const anthropic = createAnthropic({
        apiKey,
        ...(env.LLM_BASE_URL ? { baseURL: env.LLM_BASE_URL } : {}),
      });
      return anthropic(model);
    }

    case 'google': {
      const google = createGoogleGenerativeAI({
        apiKey,
        ...(env.LLM_BASE_URL ? { baseURL: env.LLM_BASE_URL } : {}),
      });
      return google(model);
    }

    case 'custom': {
      if (!env.LLM_BASE_URL) {
        throw new LlmConfigurationError(
          'LLM_BASE_URL is required when LLM_PROVIDER is set to "custom".',
        );
      }
      const custom = createOpenAI({
        apiKey,
        baseURL: env.LLM_BASE_URL,
      });
      // Use Chat Completions API for compatibility with custom OpenAI-compatible endpoints.
      return custom.chat(model);
    }
  }
}
