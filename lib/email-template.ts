export interface LeadEmailPayload {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  message?: string;
  property_id?: string;
  property_title?: string;
  type?: string;
  status?: string;
  created_at?: string;
  listing_data?: {
    title?: string;
    purpose?: string;
    type?: string;
    city?: string;
    location?: string;
    price?: number;
    area_size?: number;
    area_unit?: string;
    bedrooms?: number;
    bathrooms?: number;
    images?: string[];
  };
}

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeWhatsAppNumber(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/[^0-9]/g, '');
  if (!digits) return '923218653500';
  if (digits.startsWith('03') && digits.length >= 10) {
    return `92${digits.slice(1)}`;
  }
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  return digits;
}

function formatPktTimestamp(iso?: string): string {
  try {
    const date = iso ? new Date(iso) : new Date();
    return new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date) + ' PKT';
  } catch {
    return new Date().toISOString();
  }
}

function formatPkrCompact(price?: number): string {
  if (!price || Number.isNaN(Number(price))) return '';
  const num = Number(price);
  if (num >= 10000000) {
    return `PKR ${(num / 10000000).toFixed(2).replace(/\.00$/, '')} Crore`;
  }
  if (num >= 100000) {
    return `PKR ${(num / 100000).toFixed(2).replace(/\.00$/, '')} Lac`;
  }
  return `PKR ${num.toLocaleString('en-PK')}`;
}

export function buildLeadEmailSubject(lead: LeadEmailPayload): string {
  const source = lead.property_title || lead.type || 'Website Inquiry';
  return `🔔 New Lead: ${lead.name || 'Client'} (${lead.phone || 'No Phone'}) — ${source}`;
}

export function buildLeadEmailHtml(lead: LeadEmailPayload): string {
  const safeName = escapeHtml(lead.name || 'Website Visitor');
  const safePhone = escapeHtml(lead.phone || 'Not provided');
  const safeEmail = escapeHtml(lead.email || '');
  const safeTitle = escapeHtml(lead.property_title || 'General Website Consultation');
  const safeMessage = escapeHtml(lead.message || 'No additional message provided').replace(/\n/g, '<br />');
  const safeId = escapeHtml(lead.id || `inq-${Date.now()}`);
  const waNumber = normalizeWhatsAppNumber(lead.phone || '');
  const telHref = `tel:${escapeHtml((lead.phone || '').replace(/[^0-9+]/g, ''))}`;
  const submittedAt = escapeHtml(formatPktTimestamp(lead.created_at));

  const isListing =
    lead.type === 'Listing Submission' ||
    Boolean(lead.listing_data) ||
    (lead.message || '').startsWith('[PROPERTY SUBMISSION]');
  const isPopup = (lead.property_title || '').toLowerCase().includes('popup');

  const badgeLabel = isListing
    ? '★ PROPERTY LISTING SUBMISSION'
    : isPopup
    ? '⚡ INSTANT POPUP LEAD'
    : '📩 WEBSITE CLIENT INQUIRY';

  const ld = lead.listing_data;
  const listingBlock = ld
    ? `
      <tr>
        <td style="padding:0 28px 20px 28px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#131c31;border:1px solid #b8891a;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:14px 18px;border-bottom:1px solid #243047;background-color:#19233b;">
                <span style="font-size:11px;font-weight:800;letter-spacing:0.8px;color:#dfc47d;text-transform:uppercase;">
                  Submitted Property Specifications
                </span>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 18px;font-size:13px;line-height:1.7;color:#e2e8f0;">
                ${ld.title ? `<div><strong style="color:#ffffff;">Title:</strong> ${escapeHtml(ld.title)}</div>` : ''}
                ${ld.purpose || ld.type ? `<div><strong style="color:#ffffff;">Category:</strong> ${escapeHtml(ld.purpose === 'rent' ? 'For Rent' : 'For Sale')} • ${escapeHtml(ld.type || 'Property')}</div>` : ''}
                ${ld.city || ld.location ? `<div><strong style="color:#ffffff;">Location:</strong> ${escapeHtml(ld.location || '')}${ld.city ? ` (${escapeHtml(ld.city)})` : ''}</div>` : ''}
                ${ld.area_size ? `<div><strong style="color:#ffffff;">Area Size:</strong> ${escapeHtml(ld.area_size)} ${escapeHtml(ld.area_unit || 'Marla')}</div>` : ''}
                ${ld.price ? `<div><strong style="color:#dfc47d;">Demand Price:</strong> <span style="color:#f59e0b;font-weight:800;">${escapeHtml(formatPkrCompact(ld.price))}</span> (PKR ${Number(ld.price).toLocaleString('en-PK')})</div>` : ''}
                ${Array.isArray(ld.images) && ld.images.length > 0 ? `<div><strong style="color:#ffffff;">Photos Attached:</strong> ${ld.images.length} uploaded</div>` : ''}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    `
    : '';

  const adminUrl = 'https://citisproperty.com/admin/';
  const waPrefill = encodeURIComponent(
    `Assalam-o-Alaikum ${lead.name || ''}, thank you for contacting Citi property Real Estate regarding "${lead.property_title || 'Citi Housing Faisalabad'}". How may we assist you today?`
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New Lead Alert - Citi property Real Estate</title>
</head>
<body style="margin:0;padding:0;background-color:#070b14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#070b14;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#0f172a;border:1px solid #334155;border-radius:20px;overflow:hidden;box-shadow:0 20px 45px rgba(0,0,0,0.45);">
          <!-- Top Gold Accent Strip -->
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,#9f7211,#d4ad3f,#b8891a);"></td>
          </tr>

          <!-- Header with Brand Logo -->
          <tr>
            <td style="padding:26px 28px 20px 28px;background-color:#0b1222;border-bottom:1px solid #1e293b;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;" width="56">
                    <img src="https://citisproperty.com/logo.png" alt="Citi property Real Estate" width="48" height="48" style="display:block;border-radius:12px;border:1px solid #b8891a;background-color:#090d16;padding:4px;" />
                  </td>
                  <td style="vertical-align:middle;padding-left:14px;">
                    <div style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:#2b2109;border:1px solid #b8891a;color:#dfc47d;font-size:10px;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;">
                      ${badgeLabel}
                    </div>
                    <h1 style="margin:6px 0 0 0;font-size:20px;font-weight:800;color:#ffffff;line-height:1.25;">
                      New Website Lead Received
                    </h1>
                    <p style="margin:3px 0 0 0;font-size:12px;color:#94a3b8;">
                      Citi property Real Estate • citisproperty.com
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Key Client Details Table -->
          <tr>
            <td style="padding:24px 28px 18px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090e1a;border:1px solid #1e293b;border-radius:14px;overflow:hidden;">
                <tr>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;width:36%;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;">
                    Client Name
                  </td>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:15px;font-weight:800;color:#ffffff;">
                    ${safeName}
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;">
                    Phone / WhatsApp
                  </td>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:15px;font-weight:800;">
                    <a href="${telHref}" style="color:#34d399;text-decoration:none;">${safePhone}</a>
                  </td>
                </tr>
                ${safeEmail ? `
                <tr>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;">
                    Email
                  </td>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:13px;color:#e2e8f0;">
                    <a href="mailto:${safeEmail}" style="color:#dfc47d;text-decoration:none;">${safeEmail}</a>
                  </td>
                </tr>` : ''}
                <tr>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;">
                    Lead Source / Target
                  </td>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:13px;font-weight:700;color:#dfc47d;">
                    ${safeTitle}
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;vertical-align:top;">
                    Address / Message
                  </td>
                  <td style="padding:12px 18px;border-bottom:1px solid #1e293b;font-size:13px;line-height:1.6;color:#e2e8f0;">
                    ${safeMessage}
                  </td>
                </tr>
                <tr>
                  <td style="padding:11px 18px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;">
                    Received At
                  </td>
                  <td style="padding:11px 18px;font-size:12px;color:#94a3b8;">
                    ${submittedAt} &nbsp;•&nbsp; ID: <span style="font-family:monospace;color:#cbd5e1;">${safeId}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Optional Property Listing Specs -->
          ${listingBlock}

          <!-- Action Buttons -->
          <tr>
            <td style="padding:4px 28px 28px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding-bottom:10px;">
                    <a href="${adminUrl}" target="_blank" style="display:block;width:100%;box-sizing:border-box;padding:14px 20px;border-radius:12px;background:linear-gradient(90deg,#b8891a,#d4ad3f);color:#090d16;font-size:14px;font-weight:900;text-align:center;text-decoration:none;letter-spacing:0.2px;">
                      Open Admin Panel &amp; CRM Dashboard →
                    </a>
                  </td>
                </tr>
                <tr>
                  <td>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="49%" style="padding-right:6px;">
                          <a href="https://wa.me/${waNumber}?text=${waPrefill}" target="_blank" style="display:block;padding:12px 14px;border-radius:12px;background-color:#059669;color:#ffffff;font-size:13px;font-weight:800;text-align:center;text-decoration:none;">
                            💬 WhatsApp Client
                          </a>
                        </td>
                        <td width="49%" style="padding-left:6px;">
                          <a href="${telHref}" style="display:block;padding:12px 14px;border-radius:12px;background-color:#1e293b;border:1px solid #334155;color:#ffffff;font-size:13px;font-weight:800;text-align:center;text-decoration:none;">
                            📞 Call ${safePhone}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 28px;background-color:#080d18;border-top:1px solid #1e293b;text-align:center;font-size:11px;line-height:1.6;color:#64748b;">
              <strong style="color:#cbd5e1;">Citi property Real Estate</strong><br />
              Bypass, Samundri Rd, Citi Housing Faisalabad, 38000, Pakistan<br />
              Helpline: <a href="tel:+923218653500" style="color:#dfc47d;text-decoration:none;">+92 321 8653500</a> &nbsp;•&nbsp;
              <a href="https://citisproperty.com" style="color:#dfc47d;text-decoration:none;">citisproperty.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
