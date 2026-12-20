import { handleAiApiRequest } from './functions/lib/aiApiHandler.ts';

interface WorkerEnv {
  GEMINI_API_KEY?: string;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const aiResponse = await handleAiApiRequest(request, env.GEMINI_API_KEY);
    if (aiResponse) {
      return aiResponse;
    }
    return env.ASSETS.fetch(request);
  },
};
