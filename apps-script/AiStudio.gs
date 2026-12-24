/**
 * PatraSetu — AI Studio (Gemini OCR Pre-Fill, Official Format Drafting & Letterhead PDF)
 *
 * Human-in-the-loop by design:
 * 1. OCR pre-fills details from a scan/PDF — a person reviews and saves.
 * 2. AI drafts correspondence in all 6 HP Office Manual formats:
 *    Letter, Office Memorandum, Office Order, D.O. Letter, U.O. Note, Endorsement.
 *    Every draft remains locked until a human explicitly approves it.
 * 3. Renders per-office coloured letterhead HTML -> A4 PDF stored in the intervention folder.
 */

function callGemini_(parts, responseMime) {
  const apiKey = getProp_('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set in Apps Script Project Properties.');
  }
  const preferred = getProp_('GEMINI_MODEL', APP_CONFIG.GEMINI.DEFAULT_MODEL);
  const models = [preferred].concat(APP_CONFIG.GEMINI.FALLBACK_MODELS.filter(function (m) { return m !== preferred; }));
  let lastErr = '';

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const url = APP_CONFIG.GEMINI.ENDPOINT_BASE + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
    const body = { contents: [{ parts: parts }] };
    if (responseMime) body.generationConfig = { responseMimeType: responseMime, temperature: 0.2 };

    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code >= 200 && code < 300) {
      const json = JSON.parse(res.getContentText());
      const text = json && json.candidates && json.candidates[0] &&
        json.candidates[0].content && json.candidates[0].content.parts &&
        json.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('\n');
      if (text) return { text: text, model: model };
    }
    lastErr = 'HTTP ' + code + ' (' + model + ')';
  }
  throw new Error('AI request failed across configured models. Last error: ' + lastErr);
}

/**
 * Extracts structured inward letter metadata + searchable scanned text for human review.
 */
function ocrInwardScan_(ctx, payload) {
  if (!payload || !payload.base64) throw new Error('Attach an image or PDF scan first.');
  const mime = normalizeText_(payload.mimeType || 'image/jpeg').toLowerCase();
  if (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].indexOf(mime) === -1) {
    throw new Error('AI OCR supports PDF, JPG, PNG, and WebP scans.');
  }
  const cleanB64 = String(payload.base64).replace(/^data:[^;]+;base64,/, '');
  const prompt = [
    'You are an office diary clerk assistant for Samagra Shiksha / DIET Chamba, Himachal Pradesh.',
    'Read the attached scanned official letter (English and/or Hindi Devanagari).',
    'Return ONLY valid JSON with these keys:',
    '{ "senderName": "", "senderOffice": "", "letterNo": "", "letterDate": "YYYY-MM-DD or empty",',
    '  "subject": "", "priorityHint": "Ordinary|Urgent|Immediate|Time-bound|Most Immediate",',
    '  "dueDateHint": "YYYY-MM-DD or empty", "interventionHint": "", "extractedText": "verbatim readable text" }',
    'If a field is unreadable, return an empty string. Do NOT fabricate numbers or dates.'
  ].join('\n');

  const out = callGemini_([
    { text: prompt },
    { inlineData: { mimeType: mime, data: cleanB64 } }
  ], 'application/json');

  const parsed = parseJsonSafe_(out.text, {});
  return {
    suggestion: {
      senderName: normalizeText_(parsed.senderName),
      senderOffice: normalizeText_(parsed.senderOffice),
      letterNo: normalizeText_(parsed.letterNo),
      letterDate: normalizeText_(parsed.letterDate),
      subject: normalizeText_(parsed.subject),
      priorityHint: ENUMS.PRIORITIES.indexOf(parsed.priorityHint) !== -1 ? parsed.priorityHint : 'Ordinary',
      dueDateHint: normalizeText_(parsed.dueDateHint),
      interventionHint: normalizeText_(parsed.interventionHint),
      extractedText: normalizeText_(parsed.extractedText)
    },
    model: out.model,
    requiresHumanVerification: true
  };
}

/**
 * Drafts formal Indian/HP government correspondence in any of the 6 manual formats.
 */
function generateAiDraft_(ctx, payload) {
  const format = assertInList_(payload.format || 'Letter', ENUMS.MANUAL_FORMATS, 'format');
  const subject = normalizeText_(payload.subject);
  if (!subject) throw new Error('Enter a subject before generating a draft.');

  const formatGuide = {
    'Letter': 'Formal Government Letter with "From:", "To:", "Subject:", "Ref.:", "Sir/Madam,", numbered paragraphs, and "Yours faithfully,".',
    'Office Memorandum': 'Office Memorandum (O.M.) with centered heading "OFFICE MEMORANDUM", Subject line, third-person concise paragraphs, and "To:" list at bottom.',
    'Office Order': 'Office Order with centered heading "OFFICE ORDER", crisp operative directions, effective date, and distribution list.',
    'D.O. Letter': 'Demi-Official (D.O.) Letter with "D.O. No.", personal salutation "Dear Shri/Smt.", concise collaborative tone, and "Yours sincerely,".',
    'U.O. Note': 'Unofficial (U.O.) Note with "Subject:", brief contextual note for inter-office concurrence/comments, and "U.O. No. & Date" block at bottom.',
    'Endorsement': 'Endorsement copying a parent communication with "Copy forwarded to:" numbered list stating "for information / necessary action".'
  }[format];

  const prompt = [
    'Draft an official Himachal Pradesh Education Department communication in the exact format: ' + format + '.',
    'Format requirements: ' + formatGuide,
    'Issuing office: ' + ctx.activeOffice.officeName,
    'Subject: ' + subject,
    'Addressee: ' + normalizeText_(payload.addresseeText || 'All BPOs / BEEOs, District Chamba'),
    'Reference context: ' + normalizeText_(payload.refContext),
    'Key points from staff (keep faithful, do not invent facts/dates/amounts): ' + normalizeText_(payload.keyPoints),
    'Write clean, crisp, ready-to-approve plain text (no markdown symbols like ** or ##).'
  ].join('\n');

  const out = callGemini_([{ text: prompt }]);
  const saved = appendRecord_('Drafts', {
    DraftId: newId_('dft'),
    OfficeId: ctx.officeId,
    Format: format,
    InterventionId: normalizeText_(payload.interventionId),
    LinkedInwardId: normalizeText_(payload.linkedInwardId),
    Subject: subject,
    AddresseeText: normalizeText_(payload.addresseeText),
    CopyToText: normalizeText_(payload.copyToText),
    RefContext: normalizeText_(payload.refContext),
    KeyPoints: normalizeText_(payload.keyPoints),
    BodyText: out.text.trim(),
    SignatoryName: normalizeText_(payload.signatoryName || ctx.person.FullName),
    SignatoryDesignation: normalizeText_(payload.signatoryDesignation || ctx.activeOffice.titleAtOffice),
    Status: 'Pending Approval',
    AiModel: out.model,
    ApprovedBy: '',
    ApprovedAt: '',
    ApprovedPdfFileId: '',
    ApprovedPdfUrl: '',
    CreatedBy: ctx.email,
    CreatedAt: nowIso_(),
    UpdatedAt: nowIso_()
  });
  logAudit_(ctx.email, ctx.officeId, 'DRAFT_CREATE_AI', 'Drafts', saved.DraftId, format + ': ' + subject);
  return saved;
}

/**
 * Human Approval Gate — required before dispatch & official PDF sealing.
 */
function approveDraft_(ctx, payload) {
  return withLock_(function () {
    const draft = readRecords_('Drafts').find(function (d) {
      return d.DraftId === payload.draftId && d.OfficeId === ctx.officeId;
    });
    if (!draft) throw new Error('Draft not found.');
    if (!ctx.canApproveDraft) {
      throw new Error('Only authorized Officers or Admins can approve drafts.');
    }

    const updated = updateRecordByKey_('Drafts', 'DraftId', draft.DraftId, {
      Subject: normalizeText_(payload.subject || draft.Subject),
      AddresseeText: normalizeText_(payload.addresseeText || draft.AddresseeText),
      CopyToText: normalizeText_(payload.copyToText || draft.CopyToText),
      BodyText: normalizeText_(payload.bodyText || draft.BodyText),
      SignatoryName: normalizeText_(payload.signatoryName || draft.SignatoryName),
      SignatoryDesignation: normalizeText_(payload.signatoryDesignation || draft.SignatoryDesignation),
      Status: 'Approved',
      ApprovedBy: ctx.email,
      ApprovedAt: nowIso_(),
      UpdatedAt: nowIso_()
    });

    const pdf = generateLetterheadPdf_(ctx, {
      officeId: ctx.officeId,
      interventionId: updated.InterventionId,
      format: updated.Format,
      refNo: 'DRAFT-APPROVED',
      date: todayDateIso_(),
      subject: updated.Subject,
      addresseeText: updated.AddresseeText,
      copyToText: updated.CopyToText,
      bodyText: updated.BodyText,
      signatoryName: updated.SignatoryName,
      signatoryDesignation: updated.SignatoryDesignation
    });
    const finalDraft = updateRecordByKey_('Drafts', 'DraftId', draft.DraftId, {
      ApprovedPdfFileId: pdf.fileId,
      ApprovedPdfUrl: pdf.fileUrl,
      UpdatedAt: nowIso_()
    });
    logAudit_(ctx.email, ctx.officeId, 'DRAFT_APPROVED', 'Drafts', draft.DraftId, updated.Format);
    return finalDraft;
  });
}

/**
 * Generates an A4 PDF on the issuing office's coloured letterhead with optional logo.
 */
function generateLetterheadPdf_(ctx, data) {
  const office = readRecords_('Offices').find(function (o) { return o.OfficeId === (data.officeId || ctx.officeId); });
  if (!office) throw new Error('Office not found for letterhead.');
  const primary = safeHexColor_(office.PrimaryColor, '#132a2e');
  const accent = safeHexColor_(office.AccentColor, '#b5452e');
  const logoUrl = safeHttpsUrl_(office.LogoUrl);

  const html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    'body{font-family:Georgia,"Noto Sans Devanagari",serif;color:#1f2428;margin:0;padding:28px 34px;font-size:12pt;line-height:1.5}' +
    '.lh{border-bottom:3px solid ' + primary + ';padding-bottom:10px;margin-bottom:16px;display:flex;align-items:center;gap:14px}' +
    '.lh-bar{height:4px;background:' + accent + ';margin-bottom:16px}' +
    '.lh-logo{max-height:64px;max-width:64px}' +
    '.lh-title{font-size:14pt;font-weight:bold;color:' + primary + ';margin:0}' +
    '.lh-sub{font-size:10pt;color:#444;margin:2px 0 0}' +
    '.meta{display:flex;justify-content:space-between;font-size:10.5pt;margin-bottom:14px;font-family:monospace}' +
    '.fmt{text-align:center;font-weight:bold;text-transform:uppercase;letter-spacing:.08em;color:' + accent + ';margin:10px 0 14px}' +
    '.subj{font-weight:bold;margin:10px 0}' +
    '.body{white-space:pre-wrap;margin:12px 0 28px}' +
    '.sig{text-align:right;margin-top:34px}' +
    '.copy{font-size:10pt;border-top:1px solid #ddd;padding-top:10px;margin-top:26px}' +
    '</style></head><body>' +
    '<div class="lh">' +
      (logoUrl ? '<img class="lh-logo" src="' + escapeHtml_(logoUrl) + '" alt="Logo">' : '') +
      '<div><p class="lh-title">' + escapeHtml_(office.LetterheadTitle || office.OfficeName) + '</p>' +
      '<p class="lh-sub">' + escapeHtml_(office.LetterheadSubtitle || '') + '</p>' +
      '<p class="lh-sub">' + escapeHtml_(office.Address || '') + '</p></div>' +
    '</div><div class="lh-bar"></div>' +
    '<div class="meta"><span>No.: ' + escapeHtml_(data.refNo || '________') + '</span><span>Date: ' + escapeHtml_(formatDateDisplay_(data.date)) + '</span></div>' +
    '<p class="fmt">' + escapeHtml_(data.format || 'Letter') + '</p>' +
    (data.addresseeText ? '<p><strong>To:</strong><br>' + escapeHtml_(data.addresseeText).replace(/\n/g, '<br>') + '</p>' : '') +
    '<p class="subj">Subject: ' + escapeHtml_(data.subject || '') + '</p>' +
    '<div class="body">' + escapeHtml_(data.bodyText || '') + '</div>' +
    '<div class="sig"><strong>' + escapeHtml_(data.signatoryName || '') + '</strong><br>' +
      escapeHtml_(data.signatoryDesignation || '') + '<br>' + escapeHtml_(office.ShortName || office.OfficeName) + '</div>' +
    (data.copyToText ? '<div class="copy"><strong>Copy to:</strong><br>' + escapeHtml_(data.copyToText).replace(/\n/g, '<br>') + '</div>' : '') +
    '</body></html>';

  const pdfBlob = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf')
    .setName((data.format + '_' + (data.refNo || 'letter')).replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf');

  let folderId = office.DriveFolderId;
  if (data.interventionId) {
    const intRow = readRecords_('Interventions').find(function (i) { return i.InterventionId === data.interventionId; });
    if (intRow) folderId = ensureInterventionFolder_(intRow.OfficeId, intRow.Name, intRow.DriveFolderId);
  }
  const folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getFolderById(getProp_('ROOT_FOLDER_ID'));
  const file = folder.createFile(pdfBlob);
  return {
    fileId: file.getId(),
    fileUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(file.getId()) + '/view'
  };
}
