import { handleSendLeadEmail, WorkerEnv } from '../../worker/index';

interface PagesContext {
  request: Request;
  env: Pick<WorkerEnv, 'RESEND_API_KEY' | 'LEAD_FROM_EMAIL' | 'LEAD_TO_EMAIL'>;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  return handleSendLeadEmail(context.request, context.env);
}
