import {
  defineAppConfig,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

// A model service as config.yml declares it under `ai.llmServices`, keyed by
// its name.
export interface CrmModelService {
  title?: string;
  provider?: string;
  enabled?: boolean;
  sort?: number;
  options?: Record<string, unknown>;
  enabledModels?: { value: string; label?: string }[];
}

export interface CrmAiConfig {
  llmServices: Record<string, CrmModelService>;
}

/**
 * The model services a deployment configures for the CRM's AI, which
 * server/providers/crm-agents/model-services.ts creates on the Agents
 * plugin's Models page at start when they are not there yet. Application
 * section: the AI Employee plugin that once owned `ai` is gone, and the
 * Agents plugin reads its services only from that page.
 */
const ai: AppConfigFactory<CrmAiConfig> = defineAppConfig({
  // None by default (since 2026-12-03; DeepSeek before): a deployment
  // adds its model services on the Models page (Settings › AI › Model
  // services), which manages them afterwards, and one deleted there is
  // never made again. config.yml may still declare services with their key
  // (DeepSeek, Qwen through DashScope, OpenAI…) to be created at start; one
  // left without a key is not created, and one with a key is created again
  // whenever it is missing, so take it out of config.yml to delete it for
  // good. There is no environment variable for a key (DEEPSEEK_API_KEY until
  // 2026-12-03).
  defaults: {
    llmServices: {},
  },
});

export default ai;
