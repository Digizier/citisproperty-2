import { buildLeadEmailHtml, buildLeadEmailSubject, LeadEmailPayload } from '../lib/email-template';

export interface WorkerEnv {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  RESEND_API_KEY?: string;
  LEAD_FROM_EMAIL?: string;
  LEAD_TO_EMAIL?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

export async function handleSendLeadEmail(request: Request, env: Pick<WorkerEnv, 'RESEND_API_KEY' | 'LEAD_FROM_EMAIL' | 'LEAD_TO_EMAIL'>): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: 'RESEND_API_KEY is not configured in Cloudflare environment variables.' },
      500
    );
  }

  let lead: LeadEmailPayload;
  try {
    lead = (await request.json()) as LeadEmailPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  if (!lead || (!lead.name && !lead.phone)) {
    return jsonResponse({ ok: false, error: 'Missing required lead name or phone' }, 400);
  }

  const fromEmail = env.LEAD_FROM_EMAIL?.trim() || 'Citi property Real Estate <info@citisproperty.com>';
  const toEmail = env.LEAD_TO_EMAIL?.trim() || 'citiproperty90@gmail.com';

  const emailPayload: Record<string, unknown> = {
    from: fromEmail,
    to: [toEmail],
    subject: buildLeadEmailSubject(lead),
    html: buildLeadEmailHtml(lead),
  };

  if (lead.email && lead.email.includes('@')) {
    emailPayload.reply_to = lead.email.trim();
  }

  try {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const responseText = await resendRes.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(responseText);
    } catch {
      parsed = { raw: responseText };
    }

    if (!resendRes.ok) {
      return jsonResponse({ ok: false, status: resendRes.status, error: parsed }, resendRes.status);
    }

    return jsonResponse({ ok: true, id: parsed.id || null }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Resend API request failed';
    return jsonResponse({ ok: false, error: message }, 502);
  }
}

const workerHandler = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/send-lead-email' || url.pathname === '/api/send-lead-email/') {
      return handleSendLeadEmail(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};

export default workerHandler;
