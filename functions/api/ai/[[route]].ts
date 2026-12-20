import { handleAiApiRequest } from '../../lib/aiApiHandler.ts';

interface PagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const aiResponse = await handleAiApiRequest(context.request, context.env.GEMINI_API_KEY);
  if (aiResponse) {
    return aiResponse;
  }
  return new Response(JSON.stringify({ error: 'Not found' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
