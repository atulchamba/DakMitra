/**
 * DakMitra — Dual Senders, Spec-Aligned PDF Layout, Diary Queue & Despatch Issue (Phase 4)
 *
 * Dual fixed senders:
 *   - Principal, DIET Chamba: EDN-CHM-DIET- (dark red #7A1C1C)
 *   - District Project Officer (SS): EDN-CHM-SS- (dark blue #0B3D91)
 */

/* -------------------- Recipient Rules & Copy-To Formatting -------------------- */

function assertNoDuplicateToAndCopy_(toLines, copyLines) {
  const toSet = {};
  (toLines || []).forEach(function (l) {
    const clean = normalizeText_(l).toLowerCase().replace(/[.,।;]+$/g, '').trim();
    if (clean) toSet[clean] = normalizeText_(l);
  });
  const dups = [];
  (copyLines || []).forEach(function (l) {
    const clean = normalizeText_(l).toLowerCase().replace(/[.,।;]+$/g, '').trim();
    if (clean && toSet[clean]) dups.push(normalizeText_(l));
  });
  if (dups.length) {
    throw new Error('An office in "Send to" cannot also be in "Copy to": ' + dups.join(', '));
  }
}

function formatCopyToLine_(officeName, forAction, maxChars) {
  const base = normalizeText_(officeName).replace(/[.,।;]+$/g, '');
  if (!forAction) return base + '.';
  const full = base + ', for necessary action please.';
  const limit = maxChars || 82;
  if (full.length > limit) return base + ', for n/a please.';
  return full;
}

function formatAddresseeBlock_(lines, isHindi) {
  const clean = (lines || []).map(function (l) {
    return normalizeText_(l).replace(/[.,।;]+$/g, '');
  }).filter(Boolean);
  const stop = isHindi ? '।' : '.';
  return clean.map(function (line, idx) {
    return line + (idx === clean.length - 1 ? stop : ',');
  });
}

function chooseOptimalLineSpacing_(bodyText) {
  const len = String(bodyText || '').length;
  // Start at 1.15; tighten gently only when likely to spill a few lines onto an extra page
  if ((len > 1750 && len <= 2150) || (len > 3650 && len <= 4250)) return 1.05;
  if ((len > 1600 && len <= 1750) || (len > 3400 && len <= 3650)) return 1.10;
  return 1.15;
}

function autoFillLetterNo_(prefix, despatchNo) {
  const p = normalizeText_(prefix);
  const d = normalizeText_(despatchNo);
  if (!p) return d;
  if (/[-\/]$/.test(p) && d) return p + d;
  return p;
}

/* -------------------- Section-11 Exact A4 PDF HTML Generator -------------------- */

function buildSpecLetterHtml_(spec) {
  const senderKey = spec.senderKey === 'diet' ? 'diet' : 'dpo';
  const sender = ENUMS.FIXED_SENDERS[senderKey];
  const primary = safeHexColor_(sender.color, '#0B3D91');
  const isHindi = spec.language === 'hi' || /[\u0900-\u097F]/.test(spec.bodyText || '');
  const lineSpacing = chooseOptimalLineSpacing_(spec.bodyText || '');
  const priority = normalizeText_(spec.priority || 'Ordinary');
  const showPriority = priority && priority !== 'Ordinary';
  const addrLines = formatAddresseeBlock_(
    Array.isArray(spec.addressees) ? spec.addressees : String(spec.addresseeText || '').split('\n'),
    isHindi
  );
  const enclList = Array.isArray(spec.enclosures)
    ? spec.enclosures.filter(Boolean)
    : String(spec.enclosuresText || '').split('\n').map(normalizeText_).filter(Boolean);
  const earlierList = Array.isArray(spec.earlierLetters)
    ? spec.earlierLetters.filter(Boolean)
    : String(spec.earlierText || '').split('\n').map(normalizeText_).filter(Boolean);
  const copyItems = Array.isArray(spec.copyItems) ? spec.copyItems : [];
  assertNoDuplicateToAndCopy_(addrLines, copyItems.map(function (c) { return c.name || c; }));

  const officerName = normalizeText_(spec.officerName);
  const officerPhone = normalizeText_(spec.officerPhone);
  const sigBlock = function (withClosing) {
    return '<div class="sig-block">' +
      (withClosing ? '<p class="sig-close">' + (isHindi ? 'भवदीय,' : 'Yours faithfully,') + '</p>' : '<p class="sig-gap"></p>') +
      '<p class="sig-lines">' +
        (officerName ? '(' + escapeHtml_(officerName) + ')<br>' : '') +
        sender.signatureLines.map(escapeHtml_).join('<br>') +
        (officerPhone ? '<br>' + escapeHtml_(officerPhone) : '') +
      '</p>' +
    '</div>';
  };

  const roman = ['(i)', '(ii)', '(iii)', '(iv)', '(v)', '(vi)', '(vii)', '(viii)'];
  const paras = String(spec.bodyText || '').split(/\n{2,}/).map(normalizeText_).filter(Boolean);
  const letterNo = normalizeText_(spec.letterNo) || sender.prefix;
  const dateStr = formatDateNumeric_(spec.date || todayDateIso_());

  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    '@page{size:A4;margin:0.4in 0.5in 0.5in 0.5in}' +
    'body{font-family:"Times New Roman",Times,"Noto Sans Devanagari",serif;font-size:12pt;line-height:' + lineSpacing + ';color:#111;margin:0;padding:0}' +
    '.lh-top{border-bottom:3px solid ' + primary + ';padding-bottom:6px;margin-bottom:8px;text-align:center}' +
    '.lh-title{font-size:13pt;font-weight:bold;color:' + primary + ';margin:0}' +
    '.lh-sub{font-size:10pt;color:#222;margin:2px 0 0}' +
    '.prio{text-align:right;font-weight:bold;text-decoration:underline;margin:0 0 6px;font-size:11pt}' +
    '.meta{width:100%;border-collapse:collapse;font-weight:bold;color:' + primary + ';margin:0 0 12px}' +
    '.to-lbl{margin:0 0 2px}' +
    '.to-lines{margin:0 0 12px 1in}' +
    '.pair{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 8px}' +
    '.pair td{vertical-align:top;padding:0}' +
    '.pair .lbl{width:0.8in;white-space:nowrap}' +
    '.subj td{font-weight:bold}' +
    '.salut{font-weight:bold;margin:10px 0 6px}' +
    '.para{margin:0 0 8px;text-align:justify;text-indent:1in}' +
    '.sig-block{width:fit-content;max-width:52%;margin:16px 0 12px auto;text-align:left;page-break-inside:avoid;break-inside:avoid}' +
    '.sig-close{margin:0 0 34px}' +
    '.sig-gap{margin:0 0 26px}' +
    '.sig-lines{margin:0;line-height:1.25}' +
    '.keep-with-sig{page-break-inside:avoid;break-inside:avoid}' +
    '.encl,.earlier,.endst{margin-top:10px;font-size:11pt}' +
    '.endst-list{margin:4px 0 8px 0.35in;padding:0}' +
    '</style></head><body>' +
    '<div class="lh-top"><p class="lh-title">' + escapeHtml_(sender.title) + '</p><p class="lh-sub">' + escapeHtml_(sender.subtitle) + '</p></div>' +
    (showPriority ? '<p class="prio">' + escapeHtml_(priority.toUpperCase()) + '</p>' : '') +
    '<table class="meta"><tr><td>No. ' + escapeHtml_(letterNo) + '</td><td style="text-align:right">Date: ' + escapeHtml_(dateStr) + '</td></tr></table>' +
    (addrLines.length ? '<p class="to-lbl">To,</p><p class="to-lines">' + addrLines.map(escapeHtml_).join('<br>') + '</p>' : '') +
    '<table class="pair subj"><tr><td class="lbl">Subject:</td><td>' + escapeHtml_(spec.subject || '') + '</td></tr></table>' +
    (spec.refLine ? '<table class="pair"><tr><td class="lbl">Ref.:</td><td>' + escapeHtml_(spec.refLine) + '</td></tr></table>' : '') +
    '<div class="keep-with-sig">' +
      '<p class="salut">' + (isHindi ? 'महोदय/महोदया,' : 'Sir/Madam,') + '</p>' +
      (paras.length ? '<p class="para">' + escapeHtml_(paras[0]) + '</p>' : '') +
    '</div>' +
    paras.slice(1).map(function (p, i) {
      const isLast = i === paras.length - 2;
      return isLast
        ? '<div class="keep-with-sig"><p class="para">' + escapeHtml_(p) + '</p>' + sigBlock(true) + '</div>'
        : '<p class="para">' + escapeHtml_(p) + '</p>';
    }).join('') +
    (paras.length <= 1 ? sigBlock(true) : '') +
    (enclList.length ? '<div class="encl"><strong>Encl.-' + enclList.length + ':</strong> ' + enclList.map(escapeHtml_).join('; ') + '</div>' : '') +
    (earlierList.length ? '<div class="earlier"><strong>Earlier letters on the subject:</strong><br>' + earlierList.map(function (l, i) {
      return (roman[i] || ('(' + (i + 1) + ')')) + ' ' + escapeHtml_(l);
    }).join('<br>') + '</div>' : '') +
    (copyItems.length ? '<div class="endst keep-with-sig">' +
      '<table class="meta"><tr><td>Endst. No. ' + escapeHtml_(letterNo) + '</td><td style="text-align:right">Date: ' + escapeHtml_(dateStr) + '</td></tr></table>' +
      '<div><strong>Copy forwarded for information to:</strong></div>' +
      '<ol class="endst-list">' + copyItems.map(function (c) {
        const name = typeof c === 'string' ? c : (c.name || '');
        const fa = typeof c === 'object' && !!c.forAction;
        return '<li>' + escapeHtml_(formatCopyToLine_(name, fa, 82)) + '</li>';
      }).join('') + '</ol>' +
      sigBlock(false) +
    '</div>' : '') +
    '</body></html>';
}

/* -------------------- Private Letter Sources -------------------- */

function saveLetterSource_(ctx, payload) {
  const docId = normalizeText_(payload.docId);
  const fileId = normalizeText_(payload.fileId);
  const senderKey = payload.senderKey === 'diet' ? 'diet' : 'dpo';
  const spec = payload.spec || {};
  const stamp = nowIso_();
  return withLock_(function () {
    const existing = docId ? readRecords_('LetterSources').find(function (s) { return s.DocId === docId; }) : null;
    const record = {
      DocId: docId,
      FileId: fileId,
      OfficeId: ctx.officeId,
      SenderKey: senderKey,
      Language: spec.language === 'hi' ? 'hi' : 'en',
      SourceJson: JSON.stringify(spec).slice(0, 45000),
      CreatedBy: ctx.email,
      UpdatedAt: stamp
    };
    if (existing) return updateRecordByKey_('LetterSources', 'SourceId', existing.SourceId, record);
    return appendRecord_('LetterSources', Object.assign({ SourceId: newId_('lsrc'), CreatedAt: stamp }, record));
  });
}

/* -------------------- Unnumbered Diary Queue -------------------- */

function listUnnumberedDiary_(ctx) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (!ctx.isDiaryClerk && !ctx.isDespatchClerk && appRole !== 'Publisher' && appRole !== 'Administrator') {
    throw new Error('Only Diary/Despatch Clerks, Publishers, or Administrators can view the register queue.');
  }
  const rows = readRecords_('DiaryRegister').filter(function (r) {
    return r.OfficeId === ctx.officeId && !normalizeText_(r.DiaryNo);
  });
  return { items: rows };
}

function assignDiaryNumber_(ctx, payload) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (!ctx.isDiaryClerk && appRole !== 'Publisher' && appRole !== 'Administrator') {
    throw new Error('Only a Diary Clerk, Publisher, or Administrator can assign Diary numbers.');
  }
  const diaryId = normalizeText_(payload.diaryId);
  const row = readRecords_('DiaryRegister').find(function (r) { return r.DiaryId === diaryId; });
  if (!row) throw new Error('Diary entry not found.');
  const year = row.Year || currentYearStr_();
  return withLock_(function () {
    const cleanNo = assertUniqueRegisterNo_('DiaryRegister', row.OfficeId, year, 'DiaryNo', payload.diaryNo, 'DiaryId', diaryId);
    const updated = updateRecordByKey_('DiaryRegister', 'DiaryId', diaryId, {
      DiaryNo: cleanNo,
      UpdatedAt: nowIso_()
    });
    logAudit_(ctx.email, row.OfficeId, 'DIARY_NO_ASSIGN', 'DiaryRegister', diaryId, 'Assigned Diary No. ' + cleanNo);
    return { entry: updated, message: 'Assigned Diary No. ' + cleanNo + '.' };
  });
}

/* -------------------- Record Issue & Signed Letter Upload -------------------- */

function recordDespatchIssue_(ctx, payload) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const despatchId = normalizeText_(payload.despatchId);
  const dsp = readRecords_('DespatchRegister').find(function (d) { return d.DespatchId === despatchId; });
  if (!dsp) throw new Error('Despatch entry not found.');

  const isClerkOrAdmin = ctx.isDespatchClerk || appRole === 'Publisher' || appRole === 'Administrator';
  const linkedAction = dsp.ActionId ? readRecords_('LetterActions').find(function (a) { return a.ActionId === dsp.ActionId; }) : null;
  const isWriter = linkedAction && normalizeEmail_(linkedAction.CoordinatorEmail) === normalizeEmail_(ctx.email);
  if (!isClerkOrAdmin && !isWriter) {
    throw new Error('Only the writer, Despatch Clerk, Publisher, or Administrator can record issue.');
  }

  const mode = assertInList_(normalizeText_(payload.mode || 'Email'), ENUMS.ISSUE_MODES, 'issue mode');
  const issuedOn = normalizeText_(payload.issuedOn) || todayDateIso_();
  const year = issuedOn.slice(0, 4) || currentYearStr_();
  const prefix = normalizeText_(payload.officePrefix || dsp.OfficePrefix || ENUMS.FIXED_SENDERS.dpo.prefix);
  const letterNo = autoFillLetterNo_(normalizeText_(payload.letterNo) || prefix, payload.despatchNo);

  // Validate unique DespatchNo for same office + year
  const cleanDespatchNo = withLock_(function () {
    return assertUniqueRegisterNo_('DespatchRegister', dsp.OfficeId, year, 'DespatchNo', payload.despatchNo, 'DespatchId', despatchId);
  });

  // Regenerate numbered soft copy if in-app LetterSources exists
  let softFileId = dsp.SoftCopyFileId || '';
  let softUrl = dsp.SoftCopyUrl || '';
  let noteMsg = '';
  const srcRow = dsp.DocId ? readRecords_('LetterSources').find(function (s) { return s.DocId === dsp.DocId; }) : null;
  if (srcRow) {
    try {
      const spec = parseJsonSafe_(srcRow.SourceJson, {});
      spec.letterNo = letterNo;
      spec.date = issuedOn;
      const html = buildSpecLetterHtml_(spec);
      const pdfBlob = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf')
        .setName(('Issued_' + cleanDespatchNo).replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf');
      const folder = resolveDriveFolderForDoc_('Private', 'Published', '');
      const f = folder.createFile(pdfBlob);
      softFileId = f.getId();
      softUrl = 'https://drive.google.com/file/d/' + encodeURIComponent(softFileId) + '/view';
      noteMsg = 'Regenerated numbered PDF with ' + letterNo + '.';
    } catch (e) {
      noteMsg = 'Could not regenerate PDF (' + e.message + ').';
    }
  } else if (payload.hasNonPdfSource) {
    noteMsg = 'Non-PDF files cannot be numbered automatically; please upload the signed letter scan.';
  } else {
    // Generate a printable top-right Despatch Stamp Slip PDF for record keeping
    try {
      const slipHtml = '<html><body style="font-family:Arial,sans-serif;padding:24px"><div style="float:right;border:1px solid #0B3D91;padding:8px 12px;font-size:11pt"><strong>Despatch No.:</strong> ' +
        escapeHtml_(cleanDespatchNo) + '<br><strong>Date:</strong> ' + escapeHtml_(formatDateNumeric_(issuedOn)) +
        '<br><strong>Letter No.:</strong> ' + escapeHtml_(letterNo) + '</div><div style="clear:both;margin-top:24px"><strong>Subject:</strong> ' + escapeHtml_(dsp.Subject) + '</div></body></html>';
      const slipBlob = HtmlService.createHtmlOutput(slipHtml).getBlob().getAs('application/pdf')
        .setName(('Stamp_' + cleanDespatchNo).replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf');
      const folder = resolveDriveFolderForDoc_('Private', 'Published', '');
      const f = folder.createFile(slipBlob);
      softFileId = f.getId();
      softUrl = 'https://drive.google.com/file/d/' + encodeURIComponent(softFileId) + '/view';
      noteMsg = 'Created despatch stamp record ' + cleanDespatchNo + '.';
    } catch (e) { /* optional */ }
  }

  // Optional scanned signed copy uploaded at issue
  let signedFileId = dsp.SignedFileId || '';
  let signedUrl = dsp.SignedUrl || '';
  if (payload.signedFile && payload.signedFile.base64) {
    const folder = resolveDriveFolderForDoc_('Private', 'Published', '');
    const saved = saveValidatedDocFile_(folder, payload.signedFile.name, payload.signedFile.mimeType, payload.signedFile.base64, payload.signedFile.name);
    signedFileId = saved.fileId;
    signedUrl = saved.fileUrl;
    if (dsp.DocId) {
      withLock_(function () {
        updateRecordByKey_('Documents', 'DocId', dsp.DocId, {
          DriveFileId: signedFileId,
          FileUrl: signedUrl,
          FileName: saved.fileName,
          UpdatedAt: nowIso_()
        });
      });
    }
  }

  const updated = withLock_(function () {
    const u = updateRecordByKey_('DespatchRegister', 'DespatchId', despatchId, {
      Year: year,
      DespatchNo: cleanDespatchNo,
      OfficePrefix: prefix,
      LetterNo: letterNo,
      IssuedOn: issuedOn,
      Mode: mode,
      IssuedBy: ctx.person.FullName,
      SoftCopyFileId: softFileId,
      SoftCopyUrl: softUrl,
      SignedFileId: signedFileId,
      SignedUrl: signedUrl,
      Status: 'Issued',
      UpdatedAt: nowIso_()
    });
    if (dsp.ActionId) {
      appendLetterHistory_(dsp.ActionId, dsp.DocId, 'Issued (' + cleanDespatchNo + ')', ctx.email, ctx.person.FullName, 'Mode: ' + mode + ', Letter No.: ' + letterNo, {});
    }
    logAudit_(ctx.email, dsp.OfficeId, 'DESPATCH_ISSUE', 'DespatchRegister', despatchId, cleanDespatchNo + ' / ' + letterNo);
    return u;
  });

  return {
    despatch: updated,
    message: 'Recorded issue ' + cleanDespatchNo + ' (' + letterNo + '). ' + noteMsg
  };
}

function uploadFinalSignedLetter_(ctx, payload) {
  const despatchId = normalizeText_(payload.despatchId);
  const dsp = readRecords_('DespatchRegister').find(function (d) { return d.DespatchId === despatchId; });
  if (!dsp) throw new Error('Despatch entry not found.');
  if (!payload.file || !payload.file.base64) throw new Error('Choose the scanned signed letter.');

  const folder = resolveDriveFolderForDoc_('Private', 'Published', '');
  const saved = saveValidatedDocFile_(folder, payload.file.name, payload.file.mimeType, payload.file.base64, payload.file.name);

  const updated = withLock_(function () {
    const u = updateRecordByKey_('DespatchRegister', 'DespatchId', despatchId, {
      SignedFileId: saved.fileId,
      SignedUrl: saved.fileUrl,
      UpdatedAt: nowIso_()
    });
    // Signed letter becomes the main file; unnumbered draft stays private
    if (dsp.DocId) {
      updateRecordByKey_('Documents', 'DocId', dsp.DocId, {
        DriveFileId: saved.fileId,
        FileUrl: saved.fileUrl,
        FileName: saved.fileName,
        Visibility: 'Private',
        UpdatedAt: nowIso_()
      });
    }
    if (dsp.ActionId) {
      appendLetterHistory_(dsp.ActionId, dsp.DocId, 'Final signed letter uploaded', ctx.email, ctx.person.FullName, saved.fileName, {});
    }
    return u;
  });
  return { despatch: updated, message: 'Uploaded final signed letter. Draft copy kept privately.' };
}

/* -------------------- Addressees (Seniority-Ordered) -------------------- */

function listAddressees_() {
  return readRecords_('Addressees')
    .filter(function (a) { return toBool_(a.Active); })
    .sort(function (a, b) { return (Number(a.SeniorityOrder) || 999) - (Number(b.SeniorityOrder) || 999); });
}

function saveAddressee_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const name = normalizeText_(payload.officeName);
  if (!name) throw new Error('Office name is required.');
  const rec = {
    SeniorityOrder: String(Number(payload.seniorityOrder) || 99),
    OfficeName: name,
    ForActionDefault: toBool_(payload.forActionDefault) ? 'TRUE' : 'FALSE',
    IsBlockGroup: toBool_(payload.isBlockGroup) ? 'TRUE' : 'FALSE',
    Active: 'TRUE',
    UpdatedAt: nowIso_()
  };
  return withLock_(function () {
    if (payload.addresseeId) return updateRecordByKey_('Addressees', 'AddresseeId', payload.addresseeId, rec);
    return appendRecord_('Addressees', Object.assign({ AddresseeId: newId_('adr') }, rec));
  });
}
