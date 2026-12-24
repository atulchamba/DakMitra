/**
 * DakMitra — AI Studio (Gemini OCR Pre-Fill, Official Format Drafting & Letterhead PDF)
 *
 * Human-in-the-loop by design:
 * 1. OCR pre-fills details from a scan/PDF — a person reviews and saves.
 * 2. AI drafts correspondence in all 6 HP Office Manual formats:
 *    Letter, Office Memorandum, Office Order, D.O. Letter, U.O. Note, Endorsement.
 *    Every draft remains locked until a human explicitly approves it.
 * 3. Renders per-office coloured letterhead HTML -> A4 PDF stored in the intervention folder.
 */

function discoverGeminiModels_(apiKey) {
  const res = UrlFetchApp.fetch(APP_CONFIG.GEMINI.MODELS_LIST_URL, {
    method: 'get',
    headers: { 'x-goog-api-key': apiKey },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) return [];
  const data = parseJsonSafe_(res.getContentText(), {});
  const items = Array.isArray(data.models) ? data.models : [];
  return items
    .filter(function (m) {
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      const name = String(m.name || '').replace(/^models\//, '');
      return methods.indexOf('generateContent') !== -1 &&
        /^gemini-/i.test(name) &&
        !/embedding|tts|live|audio|imagen|veo/i.test(name);
    })
    .map(function (m) { return String(m.name || '').replace(/^models\//, ''); })
    .sort(function (a, b) {
      const score = function (n) {
        return (/flash/i.test(n) ? 10 : 0) + (/lite/i.test(n) ? -2 : 0) + (parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '0'));
      };
      return score(b) - score(a);
    })
    .slice(0, 6);
}

function callGemini_(parts, responseMime) {
  const apiKey = normalizeText_(getProp_('GEMINI_API_KEY'));
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set in Apps Script Project Properties.');
  }

  const cache = CacheService.getScriptCache();
  const cachedModel = cache.get(APP_CONFIG.GEMINI.DISCOVERED_CACHE_KEY) || '';
  const preferred = normalizeText_(getProp_('GEMINI_MODEL', APP_CONFIG.GEMINI.DEFAULT_MODEL));
  const seen = {};
  const candidates = [];
  [preferred, cachedModel].concat(APP_CONFIG.GEMINI.FALLBACK_MODELS).forEach(function (m) {
    if (m && !seen[m]) { seen[m] = true; candidates.push(m); }
  });

  const errors = [];
  let discoveredTried = false;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const url = APP_CONFIG.GEMINI.ENDPOINT_BASE + encodeURIComponent(model) + ':generateContent';
    const body = { contents: [{ parts: parts }] };
    if (responseMime) body.generationConfig = { responseMimeType: responseMime, temperature: 0.2 };

    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey }, // Supports both AQ. Auth keys and AIza keys
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code >= 200 && code < 300) {
      const json = JSON.parse(res.getContentText());
      const text = json && json.candidates && json.candidates[0] &&
        json.candidates[0].content && json.candidates[0].content.parts &&
        json.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('\n');
      if (text) {
        try { cache.put(APP_CONFIG.GEMINI.DISCOVERED_CACHE_KEY, model, 21600); } catch (e) { /* optional */ }
        return { text: text, model: model };
      }
    }
    const errBody = parseJsonSafe_(res.getContentText(), {});
    const detail = (errBody && errBody.error && errBody.error.message) ? ' - ' + String(errBody.error.message).slice(0, 120) : '';
    errors.push('HTTP ' + code + ' (' + model + ')' + detail);

    // Stop immediately on auth/key errors; no point trying other models.
    if (code === 401 || code === 403) break;

    // If hardcoded models all returned 404, auto-discover currently available models once.
    if (!discoveredTried && code === 404 && i === candidates.length - 1) {
      discoveredTried = true;
      const liveModels = discoverGeminiModels_(apiKey);
      liveModels.forEach(function (lm) {
        if (!seen[lm]) { seen[lm] = true; candidates.push(lm); }
      });
    }
  }
  throw new Error('AI request failed: ' + errors.join(' | '));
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

function formatDateNumeric_(iso) {
  const s = normalizeText_(iso || todayDateIso_()).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? (m[3] + '-' + m[2] + '-' + m[1]) : formatDateDisplay_(s);
}

function normalizeLetterBody_(bodyText, format) {
  const raw = String(bodyText || '').replace(/\r\n/g, '\n');
  const lines = raw.split('\n');
  const isLetterLike = !format || format === 'Letter' || format === 'D.O. Letter';
  let idx = 0;

  while (idx < lines.length && idx < 22) {
    const t = lines[idx].trim();
    if (!t) { idx++; continue; }
    if (/^(?:Subject|Sub\.?)\s*:/i.test(t) || /^Ref(?:erence)?\.?\s*:/i.test(t)) {
      idx++;
      continue;
    }
    if (isLetterLike && /^(?:From|To)\s*[,:]?\s*$/i.test(t)) {
      idx++;
      while (idx < lines.length && lines[idx].trim() && !/^(?:Subject|Sub\.?|Ref\.?|Sir|Madam|Dear|1\.)/i.test(lines[idx].trim())) {
        idx++;
      }
      continue;
    }
    if (isLetterLike && /^(?:Respected\s+)?Sir\s*\/?\s*Madam\s*[,:]?\s*$/i.test(t)) {
      idx++;
      continue;
    }
    if (format === 'D.O. Letter' && /^Dear\s+(?:Shri\/Smt\.?|Sir\/Madam|Shri|Smt\.)[^,\n]*,?\s*$/i.test(t)) {
      idx++;
      continue;
    }
    if ((format === 'Office Memorandum' || format === 'Office Order') && /^(?:OFFICE MEMORANDUM|OFFICE ORDER)\s*$/i.test(t)) {
      idx++;
      continue;
    }
    break;
  }

  let cleaned = lines.slice(idx);
  if (format === 'Letter' || format === 'D.O. Letter') {
    while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
    if (cleaned.length && /^Yours\s+(?:faithfully|sincerely)\s*,?\s*$/i.test(cleaned[cleaned.length - 1].trim())) {
      cleaned.pop();
    }
    while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
  }
  return cleaned.join('\n').trim();
}

function stripLeadingSubjectLine_(bodyText) {
  return normalizeLetterBody_(bodyText, '');
}

function formatLetterBodyHtml_(bodyText, format) {
  const clean = normalizeLetterBody_(bodyText, format);
  if (!clean) return '';
  const blocks = clean.split(/\n\s*\n+/);
  const paras = [];
  blocks.forEach(function (blk) {
    blk.split(/\n(?=\s*\d+[.)]\s+[A-Z])/).forEach(function (p) {
      const t = p.trim();
      if (t) paras.push(t);
    });
  });
  return paras.map(function (p) {
    const isShortList = format === 'Endorsement' && /^\d+[.)]\s+/.test(p) && p.length < 140;
    const cls = isShortList ? 'para-plain' : 'para';
    return '<p class="' + cls + '">' + escapeHtml_(p).replace(/\n/g, '<br>') + '</p>';
  }).join('');
}

function loadDriveInlinePart_(driveFileId) {
  const id = normalizeText_(driveFileId);
  if (!id) return null;
  try {
    const file = DriveApp.getFileById(id);
    if (!file) return null;
    if (file.getSize() > 8 * 1024 * 1024) return null;
    const mime = normalizeText_(file.getMimeType()).toLowerCase();
    if (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].indexOf(mime) === -1) {
      return null;
    }
    return {
      mimeType: mime,
      data: Utilities.base64Encode(file.getBlob().getBytes()),
      name: file.getName()
    };
  } catch (e) {
    return null;
  }
}

function loadReferenceLetterContext_(ctx, payload) {
  const lines = [];
  const inlineParts = [];
  const refTags = [];
  let inferredSubject = '';
  let inferredAddressee = '';
  let inferredInterventionId = '';

  const linkedInwardId = normalizeText_(payload.linkedInwardId);
  const linkedDispatchId = normalizeText_(payload.linkedDispatchId);
  const hasUploadedFile = !!(payload.refFile && payload.refFile.base64);
  if ((linkedInwardId || linkedDispatchId) && hasUploadedFile) {
    throw new Error('Choose either a received letter from the dropdown or upload a file, not both.');
  }

  if (linkedInwardId) {
    const inRow = readRecords_('InwardRegister').find(function (r) {
      return r.EntryId === linkedInwardId && r.OfficeId === ctx.officeId;
    });
    if (!inRow) throw new Error('Selected received letter was not found in your active office.');

    inferredSubject = inRow.Subject ? ('Reply to: ' + inRow.Subject) : '';
    inferredAddressee = [inRow.SenderName, inRow.SenderOffice].filter(Boolean).join('\n');
    inferredInterventionId = normalizeText_(inRow.InterventionId);
    refTags.push(
      'Diary No. ' + (inRow.DiaryNo || inRow.EntryId) +
      (inRow.LetterNo ? ' | Letter No. ' + inRow.LetterNo : '') +
      (inRow.LetterDate ? ' dt. ' + formatDateDisplay_(inRow.LetterDate) : '') +
      (inRow.SenderOffice || inRow.SenderName ? ' | From: ' + (inRow.SenderOffice || inRow.SenderName) : '')
    );

    lines.push('=== CHOSEN RECEIVED LETTER (INWARD REGISTER) ===');
    if (inRow.DiaryNo) lines.push('Diary No.: ' + inRow.DiaryNo + ' (Received: ' + formatDateDisplay_(inRow.ReceivedDate) + ')');
    if (inRow.LetterNo) lines.push('Letter No.: ' + inRow.LetterNo);
    if (inRow.LetterDate) lines.push('Letter Date: ' + formatDateDisplay_(inRow.LetterDate));
    if (inRow.SenderName) lines.push('Sender Name: ' + inRow.SenderName);
    if (inRow.SenderOffice) lines.push('Sender Office: ' + inRow.SenderOffice);
    if (inRow.Subject) lines.push('Original Subject: ' + inRow.Subject);
    if (inRow.DueDate) lines.push('Due Date: ' + formatDateDisplay_(inRow.DueDate));
    if (inRow.Remarks) lines.push('Clerk Remarks: ' + inRow.Remarks);

    const ocrText = normalizeText_(inRow.ExtractedText);
    if (ocrText) {
      lines.push('Extracted Letter Text:\n' + ocrText.slice(0, 16000));
    }
    if (inRow.DriveFileId && ocrText.length < 120) {
      const scanPart = loadDriveInlinePart_(inRow.DriveFileId);
      if (scanPart) {
        inlineParts.push({ inlineData: { mimeType: scanPart.mimeType, data: scanPart.data } });
        lines.push('Note: Full scanned file of the chosen letter is attached for reading.');
      }
    }
  } else if (linkedDispatchId) {
    const recRow = readRecords_('DispatchRecipients').find(function (rec) {
      return rec.DispatchId === linkedDispatchId && rec.RecipientOfficeId === ctx.officeId;
    });
    if (!recRow) throw new Error('Selected incoming dispatch was not found for your active office.');
    const parent = readRecords_('OutwardRegister').find(function (o) { return o.DispatchId === linkedDispatchId; });
    if (!parent) throw new Error('Original dispatch record could not be loaded.');
    const senderOff = readRecords_('Offices').find(function (o) { return o.OfficeId === recRow.SenderOfficeId; });
    const senderName = senderOff ? (senderOff.OfficeName || senderOff.ShortName) : recRow.SenderOfficeId;

    inferredSubject = parent.Subject ? ('Reply to: ' + parent.Subject) : '';
    inferredAddressee = senderName;
    inferredInterventionId = normalizeText_(parent.InterventionId);
    refTags.push(
      'Dispatch No. ' + (parent.DispatchNo || parent.DispatchId) +
      (parent.DispatchDate ? ' dt. ' + formatDateDisplay_(parent.DispatchDate) : '') +
      ' | From: ' + senderName
    );

    lines.push('=== CHOSEN RECEIVED LETTER (INTER-OFFICE DISPATCH) ===');
    if (parent.DispatchNo) lines.push('Dispatch No.: ' + parent.DispatchNo + ' (Date: ' + formatDateDisplay_(parent.DispatchDate) + ')');
    if (parent.RefNo) lines.push('Reference No.: ' + parent.RefNo);
    lines.push('Format: ' + (parent.Format || 'Letter'));
    lines.push('From Office: ' + senderName);
    if (parent.Subject) lines.push('Original Subject: ' + parent.Subject);
    if (parent.ReplyDueDate) lines.push('Reply Due Date: ' + formatDateDisplay_(parent.ReplyDueDate));
    if (parent.Summary) lines.push('Summary: ' + parent.Summary);

    const combinedText = [normalizeText_(parent.BodyText), normalizeText_(parent.ExtractedText)].filter(Boolean).join('\n\n');
    if (combinedText) {
      lines.push('Original Letter Text:\n' + combinedText.slice(0, 16000));
    }
    if (parent.DriveFileId && combinedText.length < 120) {
      const dispPart = loadDriveInlinePart_(parent.DriveFileId);
      if (dispPart) {
        inlineParts.push({ inlineData: { mimeType: dispPart.mimeType, data: dispPart.data } });
        lines.push('Note: Full PDF/scan of the chosen dispatch is attached for reading.');
      }
    }
  }

  const refFile = payload.refFile;
  if (refFile && refFile.base64) {
    const mime = normalizeText_(refFile.mimeType || 'application/pdf').toLowerCase();
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'];
    if (allowed.indexOf(mime) === -1) {
      throw new Error('Reference upload supports PDF, JPG, PNG, WebP, or TXT files.');
    }
    const cleanB64 = String(refFile.base64).replace(/^data:[^;]+;base64,/, '').trim();
    const approxBytes = Math.floor(cleanB64.length * 0.75);
    if (approxBytes > APP_CONFIG.MAX_UPLOAD_BYTES) {
      throw new Error('Uploaded reference file exceeds the 10 MB limit.');
    }
    const fileName = normalizeText_(refFile.name || 'uploaded-letter');
    refTags.push('Uploaded file: ' + fileName);
    lines.push('=== NEWLY UPLOADED REFERENCE FILE: ' + fileName + ' ===');
    if (mime === 'text/plain') {
      const txt = Utilities.newBlob(Utilities.base64Decode(cleanB64), 'text/plain').getDataAsString('UTF-8');
      lines.push(txt.slice(0, 16000));
    } else {
      inlineParts.push({ inlineData: { mimeType: mime, data: cleanB64 } });
      lines.push('Read the attached uploaded document carefully (English and/or Hindi Devanagari) and draft the response/letter accordingly.');
    }
  }

  return {
    hasReference: lines.length > 0 || inlineParts.length > 0,
    contextText: lines.join('\n'),
    inlineParts: inlineParts,
    refSummary: refTags.join(' ; '),
    inferredSubject: inferredSubject,
    inferredAddressee: inferredAddressee,
    inferredInterventionId: inferredInterventionId
  };
}

/**
 * Analyzes either a chosen received letter OR an uploaded file using Gemini AI
 * to pre-fill Subject, Ref., Intervention, and Addressee (To) when Reply is clicked.
 */
function analyzeReplyReference_(ctx, payload) {
  const ref = loadReferenceLetterContext_(ctx, payload || {});
  if (!ref.hasReference) {
    throw new Error('Choose a received letter from the dropdown or upload a file first.');
  }

  const officeInts = readRecords_('Interventions').filter(function (i) {
    return i.OfficeId === ctx.officeId && toBool_(i.Active);
  });
  const validIntIds = {};
  officeInts.forEach(function (i) { validIntIds[i.InterventionId] = true; });
  const intCatalog = officeInts.map(function (i) {
    return i.InterventionId + ' => ' + (i.Code ? i.Code + ': ' : '') + i.Name;
  }).join('\n');

  const prompt = [
    'You are an office correspondence assistant for ' + ctx.activeOffice.officeName + ' (Himachal Pradesh Education Department).',
    'Read the received letter or uploaded document carefully (English and/or Hindi Devanagari).',
    'Extract fields to prepare an official REPLY letter addressed back to its sender.',
    'Return ONLY valid JSON with these exact keys:',
    '{',
    '  "subject": "Reply subject line (concise, e.g. Reply to: ... or regarding ...)",',
    '  "refContext": "Letter No. <number> dated <DD-MM-YYYY> of <issuing office>",',
    '  "interventionId": "<exact InterventionId from the list below that best matches, or empty string>",',
    '  "addresseeText": "<sender designation and office address across short lines for the To, block>"',
    '}',
    'Do NOT invent letter numbers, dates, or addresses. Use an empty string for anything unreadable.',
    '',
    'Available Interventions for this office:',
    intCatalog || '(none configured)',
    '',
    ref.contextText
  ].join('\n');

  const out = callGemini_([{ text: prompt }].concat(ref.inlineParts), 'application/json');
  const parsed = parseJsonSafe_(out.text, {}) || {};
  const rawIntId = normalizeText_(parsed.interventionId);
  const matchedIntId = validIntIds[rawIntId]
    ? rawIntId
    : (validIntIds[ref.inferredInterventionId] ? ref.inferredInterventionId : '');

  return {
    subject: normalizeText_(parsed.subject) || ref.inferredSubject,
    refContext: normalizeText_(parsed.refContext) || ref.refSummary,
    interventionId: matchedIntId,
    addresseeText: normalizeText_(parsed.addresseeText) || ref.inferredAddressee,
    model: out.model
  };
}

/**
 * Drafts formal Indian/HP government correspondence in any of the 6 manual formats.
 * Optionally grounds the draft in either a selected received letter OR a newly uploaded file.
 */
function generateAiDraft_(ctx, payload) {
  const format = assertInList_(payload.format || 'Letter', ENUMS.MANUAL_FORMATS, 'format');
  const ref = loadReferenceLetterContext_(ctx, payload || {});
  let subject = normalizeText_(payload.subject);
  const manualRefContext = normalizeText_(payload.refContext);
  const combinedRefContext = [manualRefContext, ref.refSummary].filter(Boolean).join(' | ');
  const addresseeText = normalizeText_(payload.addresseeText || ref.inferredAddressee);
  const interventionId = normalizeText_(payload.interventionId || ref.inferredInterventionId);

  if (!subject && !ref.hasReference) {
    throw new Error('Enter a subject, choose a received letter, or upload a reference file before generating a draft.');
  }

  const formatGuide = {
    'Letter': 'Formal Government Letter body paragraphs ONLY, numbered "1. ...", "2. ..." in the classic Himachal Pradesh Education Department style (e.g., "1. I am directed to invite your attention to...", "2. In view of the above, you are requested to..."). Do NOT include From:, To:, Subject:, Ref.:, Sir/Madam, or Yours faithfully,.',
    'Office Memorandum': 'Office Memorandum (O.M.) body paragraphs ONLY, numbered third-person concise paragraphs (do NOT repeat the "OFFICE MEMORANDUM" heading or Subject:/Ref.: lines).',
    'Office Order': 'Office Order body paragraphs ONLY, crisp operative directions and effective date (do NOT repeat the "OFFICE ORDER" heading or Subject:/Ref.: lines).',
    'D.O. Letter': 'Demi-Official (D.O.) Letter body paragraphs ONLY, concise collaborative tone (do NOT include Subject:, Ref.:, Dear Shri/Smt., or Yours sincerely,).',
    'U.O. Note': 'Unofficial (U.O.) Note body paragraphs ONLY, brief contextual note for inter-office concurrence/comments (do NOT include Subject: or Ref.: lines).',
    'Endorsement': 'Endorsement body ONLY, with "Copy forwarded to:" numbered list stating "for information / necessary action" (do NOT include Subject: or Ref.: lines).'
  }[format];

  const promptLines = [
    'Draft an official Himachal Pradesh Education Department communication in the exact format: ' + format + '.',
    'Format requirements: ' + formatGuide,
    'Issuing office: ' + ctx.activeOffice.officeName,
    'Subject: ' + (subject || ref.inferredSubject || '(derive concise official subject from the reference letter/document)'),
    'Addressee: ' + addresseeText,
    'Reference context: ' + combinedRefContext,
    'Key points from staff (keep faithful, do not invent facts/dates/amounts): ' + normalizeText_(payload.keyPoints),
    'IMPORTANT FORMATTING RULE: The letterhead template automatically prints the office banner, No., Date (DD-MM-YYYY), To, bold Subject:, Ref.:, salutation (Sir/Madam,), closing (Yours faithfully,), signature block, Encl.-1:, and Copy to:. Return ONLY the clean body paragraphs separated by blank lines — do NOT repeat any of those header or closing lines.'
  ];
  if (ref.hasReference) {
    promptLines.push(
      'IMPORTANT: Draft this as an accurate letter/reply grounded in the reference letter and/or uploaded document provided below.',
      'Address every point, query, deadline, or directive asked in it, cite the original letter/dispatch number and date where legible, and use [To be filled] instead of inventing any missing data, numbers, or amounts.',
      '',
      ref.contextText
    );
  }
  const needSubjectFromAi = !subject && !ref.inferredSubject;
  let out;
  let bodyText;
  if (needSubjectFromAi) {
    promptLines.push(
      'Return ONLY valid JSON with keys: { "subject": "concise official subject line", "bodyText": "clean numbered body paragraphs only, plain text without markdown symbols like ** or ##" }.'
    );
    out = callGemini_([{ text: promptLines.join('\n') }].concat(ref.inlineParts), 'application/json');
    const parsed = parseJsonSafe_(out.text, null);
    subject = normalizeText_(parsed && parsed.subject) || 'Official reply to attached letter';
    bodyText = normalizeLetterBody_(normalizeText_(parsed && parsed.bodyText) || out.text.trim(), format);
  } else {
    subject = subject || ref.inferredSubject;
    promptLines.push('Write clean, crisp, ready-to-approve plain text (no markdown symbols like ** or ##).');
    out = callGemini_([{ text: promptLines.join('\n') }].concat(ref.inlineParts));
    bodyText = normalizeLetterBody_(out.text.trim(), format);
  }

  const saved = appendRecord_('Drafts', {
    DraftId: newId_('dft'),
    OfficeId: ctx.officeId,
    Format: format,
    InterventionId: interventionId,
    LinkedInwardId: normalizeText_(payload.linkedInwardId || payload.linkedDispatchId),
    Subject: subject,
    AddresseeText: addresseeText,
    CopyToText: normalizeText_(payload.copyToText),
    RefContext: combinedRefContext,
    KeyPoints: normalizeText_(payload.keyPoints),
    BodyText: bodyText,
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
  logAudit_(ctx.email, ctx.officeId, 'DRAFT_CREATE_AI', 'Drafts', saved.DraftId, format + ': ' + subject + (ref.refSummary ? ' [Ref: ' + ref.refSummary + ']' : ''));
  try { syncDraftRecipientsToDirectory_(ctx, addresseeText, normalizeText_(payload.copyToText)); } catch (e) { /* non-blocking */ }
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
      refContext: normalizeText_(payload.refContext || updated.RefContext),
      enclosures: normalizeText_(payload.enclosures),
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
    try { syncDraftRecipientsToDirectory_(ctx, updated.AddresseeText, updated.CopyToText); } catch (e) { /* non-blocking */ }
    return finalDraft;
  });
}

function resolvePdfImageSrc_(url) {
  const s = normalizeText_(url);
  if (!s) return '';
  const driveId = extractDriveFileId_(s);
  if (driveId) {
    try {
      const file = DriveApp.getFileById(driveId);
      if (file && file.getSize() <= 5 * 1024 * 1024) {
        const mime = normalizeText_(file.getMimeType()).toLowerCase();
        if (['image/png', 'image/jpeg', 'image/webp'].indexOf(mime) !== -1) {
          return 'data:' + mime + ';base64,' + Utilities.base64Encode(file.getBlob().getBytes());
        }
      }
    } catch (e) { /* fall through to https URL */ }
  }
  return safeHttpsUrl_(s);
}

/**
 * Generates an A4 PDF on the issuing office's coloured letterhead matching the
 * official Samagra Shiksha / HP Education Department letter format.
 */
function generateLetterheadPdf_(ctx, data) {
  const office = readRecords_('Offices').find(function (o) { return o.OfficeId === (data.officeId || ctx.officeId); });
  if (!office) throw new Error('Office not found for letterhead.');
  const primary = safeHexColor_(office.PrimaryColor, '#0b4fa3');
  const accent = safeHexColor_(office.AccentColor, '#f29d12');
  const letterheadSrc = resolvePdfImageSrc_(office.LetterheadUrl);
  const logoSrc = resolvePdfImageSrc_(office.LogoUrl);
  const format = data.format || 'Letter';
  const isLetterLike = format === 'Letter' || format === 'D.O. Letter';
  const showSigName = data.signatoryName && data.signatoryName !== 'System Administrator';
  const refNoText = data.refNo && data.refNo !== 'DRAFT-APPROVED'
    ? data.refNo
    : ((office.Code || 'OFF') + '-__________');

  const bannerHtml = letterheadSrc
    ? '<div class="lh-banner-wrap"><img class="lh-banner-img" src="' + escapeHtml_(letterheadSrc) + '" alt="Letterhead"></div>'
    : '<table class="lh-table"><tr>' +
        (logoSrc ? '<td class="lh-logo-cell"><img class="lh-logo" src="' + escapeHtml_(logoSrc) + '" alt="Logo"></td>' : '') +
        '<td class="lh-text-cell">' +
          '<p class="lh-title">' + escapeHtml_(office.LetterheadTitle || office.OfficeName) + '</p>' +
          (office.LetterheadSubtitle ? '<p class="lh-sub">' + escapeHtml_(office.LetterheadSubtitle) + '</p>' : '') +
          (office.Address ? '<p class="lh-addr">' + escapeHtml_(office.Address) + '</p>' : '') +
          ((office.Email || office.Phone) ? '<p class="lh-addr">' +
            escapeHtml_([office.Email, office.Phone].filter(Boolean).join('  |  ')) + '</p>' : '') +
        '</td>' +
      '</tr></table>';

  const html =
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    '@page{size:A4;margin:14mm 16mm}' +
    'body{font-family:"Times New Roman",Times,Georgia,"Noto Sans Devanagari",serif;color:#111;margin:0;padding:0;font-size:11.5pt;line-height:1.48}' +
    '.lh-banner-wrap{width:100%;margin:0}' +
    '.lh-banner-img{display:block;width:100%;max-height:38mm;object-fit:contain}' +
    '.lh-table{width:100%;border-collapse:collapse;background:#eef4fc}' +
    '.lh-logo-cell{width:76px;padding:10px 12px;vertical-align:middle;text-align:center}' +
    '.lh-logo{max-height:60px;max-width:60px}' +
    '.lh-text-cell{padding:10px 14px;border-left:1.5px solid #9aa9bd;vertical-align:middle}' +
    '.lh-title{font-family:Arial,Helvetica,sans-serif;font-size:13pt;font-weight:bold;color:' + primary + ';margin:0;line-height:1.25}' +
    '.lh-sub{font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;font-weight:bold;color:' + primary + ';margin:2px 0 0;line-height:1.28}' +
    '.lh-addr{font-family:Arial,Helvetica,sans-serif;font-size:9pt;color:#1f2937;margin:2px 0 0}' +
    '.lh-bar{width:100%;border-collapse:collapse;margin-bottom:10px}' +
    '.lh-bar-p{height:4px;width:70%;background:' + primary + '}' +
    '.lh-bar-a{height:4px;width:30%;background:' + accent + '}' +
    '.meta{width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;font-weight:bold;color:' + primary + ';margin:2px 0 16px}' +
    '.fmt{text-align:center;font-weight:bold;text-transform:uppercase;text-decoration:underline;letter-spacing:.06em;margin:6px 0 12px}' +
    '.to-lbl{margin:0 0 2px}' +
    '.to-lines{margin:0 0 16px 24mm}' +
    '.pair{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 10px}' +
    '.pair td{vertical-align:top;padding:0;font-size:11.5pt}' +
    '.pair .lbl{width:24mm;box-sizing:border-box;padding:0 3mm 0 0;white-space:nowrap}' +
    '.subj td{font-weight:bold}' +
    '.salut{font-weight:bold;margin:14px 0 8px}' +
    '.body{margin:8px 0 20px}' +
    '.para{margin:0 0 10px;text-align:justify;text-indent:24mm}' +
    '.para-plain{margin:0 0 7px;text-align:justify}' +
    '.sig-wrap{margin:24px 0 16px 54%;text-align:left;font-size:11.5pt;line-height:1.4}' +
    '.sig-close{margin:0 0 42px}' +
    '.copy{font-size:10pt;border-top:1px dashed #ccc;padding-top:10px;margin-top:20px;white-space:pre-wrap}' +
    '</style></head><body>' +
    bannerHtml +
    '<table class="lh-bar"><tr><td class="lh-bar-p"></td><td class="lh-bar-a"></td></tr></table>' +
    '<table class="meta"><tr><td>No. ' + escapeHtml_(refNoText) + '</td><td style="text-align:right">Date: ' + escapeHtml_(formatDateNumeric_(data.date)) + '</td></tr></table>' +
    (format !== 'Letter' ? '<p class="fmt">' + escapeHtml_(format) + '</p>' : '') +
    (data.addresseeText ? '<p class="to-lbl">To,</p><p class="to-lines">' + escapeHtml_(data.addresseeText).replace(/\n/g, '<br>') + '</p>' : '') +
    '<table class="pair subj"><tr><td class="lbl">Subject:</td><td>' + escapeHtml_(data.subject || '') + '</td></tr></table>' +
    (data.refContext ? '<table class="pair"><tr><td class="lbl">Ref.:</td><td>' + escapeHtml_(data.refContext) + '</td></tr></table>' : '') +
    (isLetterLike ? '<p class="salut">' + (format === 'D.O. Letter' ? 'Dear Shri/Smt.,' : 'Sir/Madam,') + '</p>' : '') +
    '<div class="body">' + formatLetterBodyHtml_(data.bodyText || '', format) + '</div>' +
    '<div class="sig-wrap">' +
      (isLetterLike ? '<p class="sig-close">' + (format === 'D.O. Letter' ? 'Yours sincerely,' : 'Yours faithfully,') + '</p>' : '<p class="sig-close">&nbsp;</p>') +
      '<p style="margin:0">' +
        (showSigName ? '<strong>' + escapeHtml_(data.signatoryName) + '</strong><br>' : '') +
        escapeHtml_(data.signatoryDesignation || office.ShortName || office.OfficeName) + '<br>' +
        escapeHtml_(office.Address || office.ShortName || office.OfficeName) +
      '</p>' +
    '</div>' +
    (data.enclosures ? '<table class="pair" style="margin-top:14px"><tr><td class="lbl">Encl.-1:</td><td>' + escapeHtml_(data.enclosures) + '</td></tr></table>' : '') +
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
