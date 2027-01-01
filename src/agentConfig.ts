export interface AgentConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}
export const defaultAgentConfig = (): AgentConfig => ({
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKey: "",
});

export const AGENT_CONFIG_KEY = "diyjobresume.agent.v1";
let session: Pick<AgentConfig, "baseUrl" | "apiKey"> | undefined;

export function saveAgentConfig({ baseUrl, model, apiKey }: AgentConfig) {
  localStorage.setItem(AGENT_CONFIG_KEY, JSON.stringify({ baseUrl, model }));
  session = apiKey ? { baseUrl, apiKey } : undefined;
}
export function loadAgentConfig(): AgentConfig {
  try {
    const raw = localStorage.getItem(AGENT_CONFIG_KEY);
    if (!raw) return defaultAgentConfig();
    const saved = JSON.parse(raw);
    const baseUrl = String(saved.baseUrl || defaultAgentConfig().baseUrl);
    const model = String(saved.model || defaultAgentConfig().model);
    if (Object.hasOwn(saved, "apiKey")) {
      try {
        saveAgentConfig({ baseUrl, model, apiKey: String(saved.apiKey || "") });
      } catch {
        localStorage.removeItem(AGENT_CONFIG_KEY);
      }
    }
    return {
      baseUrl,
      model,
      apiKey: session?.baseUrl === baseUrl ? session.apiKey : "",
    };
  } catch {
    return defaultAgentConfig();
  }
}
