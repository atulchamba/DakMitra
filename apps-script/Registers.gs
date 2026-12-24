/**
 * DakMitra — Core Registers, Verbal Directions, Dispatch Tracking & Unified Search
 *
 * Every office maintains its own isolated:
 * - Inward (Diary) Register (manual Diary No., duplicate blocked per Office + Year)
 * - Outward (Dispatch) Register (manual Dispatch No., duplicate blocked per Office + Year)
 * - Verbal Directions log (minimal-typing 3-field capture: Who, What, Due Date)
 * - Interventions (each belongs to one Office, with Coordinator + Assistant + Drive folder)
 *
 * Outward letters sent to multiple offices are tracked per recipient row in
 * DispatchRecipients: Sent -> Received -> Replied -> Accepted | Returned.
 */

function getWorkspaceBootstrap_(ctx) {
  const allOffices = readRecords_('Offices').filter(function (o) { return toBool_(o.Active); });
  const interventions = readRecords_('Interventions').filter(function (i) {
    return toBool_(i.Active) && i.OfficeId === ctx.officeId;
  });
  const peopleIds = {};
  const officeMembers = readRecords_('Memberships')
    .filter(function (m) { return toBool_(m.Active) && m.OfficeId === ctx.officeId; });
  officeMembers.forEach(function (m) { peopleIds[m.PersonId] = m; });

  const officeStaff = readRecords_('People')
    .filter(function (p) { return toBool_(p.Active) && !!peopleIds[p.PersonId]; })
    .map(function (p) {
      const m = peopleIds[p.PersonId];
      return {
        personId: p.PersonId,
        fullName: p.FullName,
        email: p.Email,
        phone: p.Phone,
        role: m.Role,
        title: m.TitleAtOffice || p.Designation
      };
    });

  const inward = readRecords_('InwardRegister').filter(function (r) { return r.OfficeId === ctx.officeId; });
  const outward = readRecords_('OutwardRegister').filter(function (r) { return r.OfficeId === ctx.officeId; });
  const allRecipients = readRecords_('DispatchRecipients');
  const recipientsByDispatch = {};
  allRecipients.forEach(function (rec) {
    if (!recipientsByDispatch[rec.DispatchId]) recipientsByDispatch[rec.DispatchId] = [];
    recipientsByDispatch[rec.DispatchId].push(decorateRecipient_(rec, outward));
  });

  // Incoming letters dispatched TO this office from other offices
  const officesById = {};
  allOffices.forEach(function (o) { officesById[o.OfficeId] = o; });
  const allOutwardById = {};
  readRecords_('OutwardRegister').forEach(function (o) { allOutwardById[o.DispatchId] = o; });
  const incomingDispatches = allRecipients
    .filter(function (rec) { return rec.RecipientOfficeId === ctx.officeId; })
    .map(function (rec) {
      const parent = allOutwardById[rec.DispatchId];
      if (!parent) return null;
      const senderOff = officesById[rec.SenderOfficeId];
      return {
        rowId: rec.RowId,
        dispatchId: rec.DispatchId,
        senderOfficeId: rec.SenderOfficeId,
        senderOfficeName: senderOff ? (senderOff.OfficeName || senderOff.ShortName) : rec.SenderOfficeId,
        dispatchNo: parent.DispatchNo,
        dispatchDate: parent.DispatchDate,
        refNo: parent.RefNo,
        format: parent.Format,
        subject: parent.Subject,
        interventionId: parent.InterventionId,
        summary: parent.Summary,
        bodyText: String(parent.BodyText || '').slice(0, 2000),
        extractedText: String(parent.ExtractedText || '').slice(0, 2000),
        driveFileId: parent.DriveFileId,
        replyDueDate: parent.ReplyDueDate,
        priority: parent.Priority,
        pdfUrl: parent.PdfUrl,
        status: rec.Status,
        receivedAt: rec.ReceivedAt,
        repliedAt: rec.RepliedAt,
        replyNote: rec.ReplyNote,
        replyFileUrl: rec.ReplyFileUrl,
        decisionNote: rec.DecisionNote,
        overdue: isOverdue_(parent.ReplyDueDate, rec.Status, ['Accepted', 'Replied'])
      };
    })
    .filter(Boolean);

  const verbal = readRecords_('VerbalDirections').filter(function (v) { return v.OfficeId === ctx.officeId; });
  const drafts = readRecords_('Drafts').filter(function (d) { return d.OfficeId === ctx.officeId; });
  const categories = readRecords_('Categories').filter(function (c) { return toBool_(c.Active); });

  return {
    stamp: getChangeStamp(),
    user: {
      personId: ctx.person.PersonId,
      fullName: ctx.person.FullName,
      email: ctx.email,
      designation: ctx.person.Designation,
      appRole: ctx.appRole || normalizeAppRole_(ctx.role),
      isDiaryClerk: !!ctx.isDiaryClerk,
      isDespatchClerk: !!ctx.isDespatchClerk,
      isWebsiteOwner: !!ctx.isWebsiteOwner
    },
    activeOffice: ctx.activeOffice,
    memberships: ctx.memberships,
    offices: allOffices,
    officeStaff: officeStaff,
    interventions: interventions,
    categories: categories,
    inward: inward.sort(byCreatedDesc_),
    outward: outward.map(function (o) {
      const recs = recipientsByDispatch[o.DispatchId] || [];
      return Object.assign({}, o, {
        recipients: recs,
        overdueCount: recs.filter(function (r) { return r.overdue; }).length
      });
    }).sort(byCreatedDesc_),
    incomingDispatches: incomingDispatches,
    verbal: verbal.map(function (v) {
      return Object.assign({}, v, { overdue: isOverdue_(v.DueDate, v.Status, ['Done', 'Converted']) });
    }).sort(byCreatedDesc_),
    drafts: drafts.sort(byCreatedDesc_),
    recipientDirectory: buildRecipientDirectory_(allRecipients),
    enums: ENUMS
  };
}

function decorateRecipient_(rec, outwardList) {
  const parent = outwardList.find(function (o) { return o.DispatchId === rec.DispatchId; });
  const due = parent ? parent.ReplyDueDate : '';
  return Object.assign({}, rec, {
    replyDueDate: due,
    overdue: isOverdue_(due, rec.Status, ['Accepted'])
  });
}

function byCreatedDesc_(a, b) {
  return String(b.CreatedAt || b.UpdatedAt || '').localeCompare(String(a.CreatedAt || a.UpdatedAt || ''));
}

/* -------------------- Inward (Diary) Register -------------------- */

function saveInwardEntry_(ctx, payload) {
  return withLock_(function () {
    const receivedDate = normalizeText_(payload.receivedDate) || todayDateIso_();
    const year = normalizeText_(payload.year) || receivedDate.slice(0, 4) || currentYearStr_();
    const diaryNo = assertUniqueRegisterNo_(
      'InwardRegister',
      ctx.officeId,
      year,
      'DiaryNo',
      payload.diaryNo,
      payload.entryId ? 'EntryId' : '',
      payload.entryId || ''
    );
    const subject = normalizeText_(payload.subject);
    if (!subject) throw new Error('Subject is required.');

    const priority = payload.priority || 'Ordinary';
    assertInList_(priority, ENUMS.PRIORITIES, 'priority');

    let interventionFolderId = '';
    const intId = normalizeText_(payload.interventionId);
    if (intId) {
      const intRow = readRecords_('Interventions').find(function (i) {
        return i.InterventionId === intId && i.OfficeId === ctx.officeId;
      });
      if (!intRow) throw new Error('Selected intervention does not belong to your active office.');
      interventionFolderId = ensureInterventionFolder_(ctx.officeId, intRow.Name, intRow.DriveFolderId);
      if (interventionFolderId !== intRow.DriveFolderId) {
        updateRecordByKey_('Interventions', 'InterventionId', intId, {
          DriveFolderId: interventionFolderId,
          UpdatedAt: nowIso_()
        });
      }
    }

    let fileInfo = { fileId: '', fileName: '', fileUrl: '' };
    if (payload.file && payload.file.base64) {
      const targetFolder = interventionFolderId || (
        readRecords_('Offices').find(function (o) { return o.OfficeId === ctx.officeId; }) || {}
      ).DriveFolderId;
      fileInfo = saveBase64ToFolder_(
        targetFolder,
        payload.file.name || ('Diary_' + diaryNo + '.pdf'),
        payload.file.mimeType || 'application/pdf',
        payload.file.base64
      );
    }

    const ocrReviewed = toBool_(payload.ocrReviewed);
    const record = {
      EntryId: newId_('inw'),
      OfficeId: ctx.officeId,
      Year: year,
      DiaryNo: diaryNo,
      ReceivedDate: receivedDate,
      Mode: payload.mode || 'Post',
      SenderName: normalizeText_(payload.senderName),
      SenderOffice: normalizeText_(payload.senderOffice),
      LetterNo: normalizeText_(payload.letterNo),
      LetterDate: normalizeText_(payload.letterDate),
      Subject: subject,
      InterventionId: intId,
      Priority: priority,
      DueDate: normalizeText_(payload.dueDate) || addDaysIso_(receivedDate, ENUMS.PRIORITY_DAYS[priority] || 3),
      AssignedToEmail: normalizeEmail_(payload.assignedToEmail),
      Status: payload.status || 'Logged',
      Visibility: payload.visibility === 'Public' ? 'Public' : 'Internal',
      DriveFileId: fileInfo.fileId,
      FileName: fileInfo.fileName,
      FileUrl: fileInfo.fileUrl,
      ExtractedText: normalizeText_(payload.extractedText).slice(0, 30000),
      OcrSource: normalizeText_(payload.ocrSource),
      OcrReviewedBy: ocrReviewed ? ctx.email : '',
      OcrReviewedAt: ocrReviewed ? nowIso_() : '',
      Remarks: normalizeText_(payload.remarks),
      CreatedBy: ctx.email,
      CreatedAt: nowIso_(),
      UpdatedAt: nowIso_()
    };
    const saved = appendRecord_('InwardRegister', record);
    if (record.Visibility === 'Public') invalidatePublicCache_();
    logAudit_(ctx.email, ctx.officeId, 'INWARD_CREATE', 'InwardRegister', saved.EntryId, 'Diary No. ' + diaryNo);
    return saved;
  });
}

function verifyInwardOcr_(ctx, payload) {
  return withLock_(function () {
    const entry = readRecords_('InwardRegister').find(function (r) {
      return r.EntryId === payload.entryId && r.OfficeId === ctx.officeId;
    });
    if (!entry) throw new Error('Inward entry not found in this office.');
    const updated = updateRecordByKey_('InwardRegister', 'EntryId', entry.EntryId, {
      OcrReviewedBy: ctx.email,
      OcrReviewedAt: nowIso_(),
      Status: entry.Status === 'Needs Review' ? 'Logged' : entry.Status,
      UpdatedAt: nowIso_()
    });
    logAudit_(ctx.email, ctx.officeId, 'INWARD_OCR_VERIFY', 'InwardRegister', entry.EntryId, 'OCR verified by human');
    return updated;
  });
}

/* -------------------- Verbal Directions -------------------- */

function saveVerbalDirection_(ctx, payload) {
  return withLock_(function () {
    const whoName = normalizeText_(payload.whoName);
    const what = normalizeText_(payload.what);
    if (!whoName || !what) throw new Error('Both "Who" and "What" are required.');
    const record = {
      DirectionId: newId_('vrb'),
      OfficeId: ctx.officeId,
      WhoName: whoName,
      WhoEmail: normalizeEmail_(payload.whoEmail),
      What: what,
      DueDate: normalizeText_(payload.dueDate) || todayDateIso_(),
      Priority: ENUMS.PRIORITIES.indexOf(payload.priority) !== -1 ? payload.priority : 'Ordinary',
      InterventionId: normalizeText_(payload.interventionId),
      Status: 'Open',
      ConvertedType: '',
      ConvertedRefId: '',
      CompletionNote: '',
      CreatedBy: ctx.email,
      CreatedAt: nowIso_(),
      UpdatedAt: nowIso_()
    };
    const saved = appendRecord_('VerbalDirections', record);
    logAudit_(ctx.email, ctx.officeId, 'VERBAL_CREATE', 'VerbalDirections', saved.DirectionId, whoName + ': ' + what.slice(0, 80));
    return Object.assign({}, saved, { overdue: isOverdue_(saved.DueDate, saved.Status, ['Done', 'Converted']) });
  });
}

function updateVerbalStatus_(ctx, payload) {
  return withLock_(function () {
    const dir = readRecords_('VerbalDirections').find(function (v) {
      return v.DirectionId === payload.directionId && v.OfficeId === ctx.officeId;
    });
    if (!dir) throw new Error('Verbal direction not found in this office.');
    const status = assertInList_(payload.status, ENUMS.VERBAL_STATUSES, 'status');
    const updated = updateRecordByKey_('VerbalDirections', 'DirectionId', dir.DirectionId, {
      Status: status,
      CompletionNote: normalizeText_(payload.note || dir.CompletionNote),
      UpdatedAt: nowIso_()
    });
    logAudit_(ctx.email, ctx.officeId, 'VERBAL_STATUS', 'VerbalDirections', dir.DirectionId, status);
    return updated;
  });
}

/* -------------------- Outward (Dispatch) & Multi-Office Tracking -------------------- */

function saveOutwardDispatch_(ctx, payload) {
  return withLock_(function () {
    const dispatchDate = normalizeText_(payload.dispatchDate) || todayDateIso_();
    const year = normalizeText_(payload.year) || dispatchDate.slice(0, 4) || currentYearStr_();
    const dispatchNo = assertUniqueRegisterNo_(
      'OutwardRegister',
      ctx.officeId,
      year,
      'DispatchNo',
      payload.dispatchNo,
      '',
      ''
    );

    const format = payload.format || 'Letter';
    assertInList_(format, ENUMS.MANUAL_FORMATS, 'format');
    const priority = payload.priority || 'Ordinary';
    assertInList_(priority, ENUMS.PRIORITIES, 'priority');
    const subject = normalizeText_(payload.subject);
    if (!subject) throw new Error('Subject is required.');

    // If linked to a Draft, verify human approval gate!
    let approvedBy = normalizeText_(payload.approvedBy);
    let approvedAt = normalizeText_(payload.approvedAt);
    let bodyText = normalizeText_(payload.bodyText);
    if (payload.draftId) {
      const draft = readRecords_('Drafts').find(function (d) {
        return d.DraftId === payload.draftId && d.OfficeId === ctx.officeId;
      });
      if (!draft) throw new Error('Draft not found.');
      if (draft.Status !== 'Approved' && draft.Status !== 'Dispatched') {
        throw new Error('Every AI/manual draft must be explicitly approved by a person before dispatch.');
      }
      approvedBy = draft.ApprovedBy;
      approvedAt = draft.ApprovedAt;
      bodyText = bodyText || draft.BodyText;
      updateRecordByKey_('Drafts', 'DraftId', draft.DraftId, { Status: 'Dispatched', UpdatedAt: nowIso_() });
    }

    const intId = normalizeText_(payload.interventionId);
    const pdfInfo = { fileId: '', pdfUrl: '' };
    if (payload.generatePdf) {
      const rendered = generateLetterheadPdf_(ctx, {
        officeId: ctx.officeId,
        interventionId: intId,
        format: format,
        refNo: payload.refNo || dispatchNo,
        date: dispatchDate,
        subject: subject,
        addresseeText: normalizeText_(payload.addresseeText),
        copyToText: normalizeText_(payload.copyToText),
        bodyText: bodyText,
        signatoryName: normalizeText_(payload.signatoryName || ctx.person.FullName),
        signatoryDesignation: normalizeText_(payload.signatoryDesignation || ctx.activeOffice.titleAtOffice)
      });
      pdfInfo.fileId = rendered.fileId;
      pdfInfo.pdfUrl = rendered.fileUrl;
    }

    const record = {
      DispatchId: newId_('out'),
      OfficeId: ctx.officeId,
      Year: year,
      DispatchNo: dispatchNo,
      DispatchDate: dispatchDate,
      Format: format,
      RefNo: normalizeText_(payload.refNo) || dispatchNo,
      Subject: subject,
      InterventionId: intId,
      LinkedInwardId: normalizeText_(payload.linkedInwardId),
      DraftId: normalizeText_(payload.draftId),
      Priority: priority,
      ReplyDueDate: normalizeText_(payload.replyDueDate) || addDaysIso_(dispatchDate, ENUMS.PRIORITY_DAYS[priority] || 3),
      Mode: payload.mode || 'Portal + Email',
      Visibility: payload.visibility === 'Public' ? 'Public' : 'Internal',
      Summary: normalizeText_(payload.summary),
      BodyText: bodyText.slice(0, 30000),
      ExtractedText: normalizeText_(payload.extractedText || bodyText).slice(0, 30000),
      ApprovedBy: approvedBy || ctx.email,
      ApprovedAt: approvedAt || nowIso_(),
      DriveFileId: pdfInfo.fileId,
      PdfUrl: pdfInfo.pdfUrl,
      CreatedBy: ctx.email,
      CreatedAt: nowIso_(),
      UpdatedAt: nowIso_()
    };
    const saved = appendRecord_('OutwardRegister', record);

    const recipientOffices = Array.isArray(payload.recipientOfficeIds) ? payload.recipientOfficeIds : [];
    const officesById = {};
    readRecords_('Offices').forEach(function (o) { officesById[o.OfficeId] = o; });
    const createdRecipients = [];

    recipientOffices.forEach(function (rid) {
      const target = officesById[rid];
      if (!target) return;
      createdRecipients.push(appendRecord_('DispatchRecipients', {
        RowId: newId_('rcp'),
        DispatchId: saved.DispatchId,
        SenderOfficeId: ctx.officeId,
        RecipientOfficeId: rid,
        RecipientName: target.ShortName || target.OfficeName,
        IsCopyTo: 'FALSE',
        Status: 'Sent',
        ReceivedAt: '',
        RepliedAt: '',
        ReplyNote: '',
        ReplyFileId: '',
        ReplyFileUrl: '',
        DecisionBy: '',
        DecisionAt: '',
        DecisionNote: '',
        UpdatedAt: nowIso_()
      }));
    });

    if (record.Visibility === 'Public') invalidatePublicCache_();
    logAudit_(ctx.email, ctx.officeId, 'OUTWARD_DISPATCH', 'OutwardRegister', saved.DispatchId, 'Dispatch No. ' + dispatchNo);
    return Object.assign({}, saved, { recipients: createdRecipients });
  });
}

function cleanRecipientEntry_(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\d+\s*[.)]\s*/, '').replace(/^[-•*]\s+/, '').trim();
  s = s.replace(/[;,]+$/, '').trim();
  if (s.length < 2 || s.length > 180) return '';
  return s;
}

function extractRecipientLines_(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(cleanRecipientEntry_)
    .filter(function (s) { return !!s && !/^(to|copy to|endorsement|from):?$/i.test(s); });
}

function buildRecipientDirectory_(allRecipients) {
  const seen = {};
  const list = [];
  (allRecipients || []).forEach(function (r) {
    const clean = cleanRecipientEntry_(r.RecipientName);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen[key]) {
      if (toBool_(r.IsCopyTo)) seen[key].isCopyTo = true;
      if (!seen[key].officeId && r.RecipientOfficeId) seen[key].officeId = r.RecipientOfficeId;
      return;
    }
    const entry = {
      name: clean,
      officeId: normalizeText_(r.RecipientOfficeId),
      isCopyTo: toBool_(r.IsCopyTo),
      source: r.DispatchId === 'DIRECTORY' ? 'saved' : 'dispatch'
    };
    seen[key] = entry;
    list.push(entry);
  });
  list.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return list;
}

function saveRecipientDirectoryEntries_(ctx, names, isCopyTo) {
  const rawList = Array.isArray(names) ? names.slice(0, 60) : [];
  const cleaned = rawList.map(cleanRecipientEntry_).filter(Boolean);
  if (!cleaned.length) return { added: [], directory: buildRecipientDirectory_(readRecords_('DispatchRecipients')) };

  const existingRows = readRecords_('DispatchRecipients');
  const seen = {};
  existingRows.forEach(function (r) {
    const key = cleanRecipientEntry_(r.RecipientName).toLowerCase();
    if (key) seen[key] = true;
  });

  const officeByName = {};
  readRecords_('Offices').forEach(function (o) {
    if (o.ShortName) officeByName[o.ShortName.trim().toLowerCase()] = o.OfficeId;
    if (o.OfficeName) officeByName[o.OfficeName.trim().toLowerCase()] = o.OfficeId;
  });

  const added = [];
  cleaned.forEach(function (name) {
    const key = name.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    const row = appendRecord_('DispatchRecipients', {
      RowId: newId_('rcpdir'),
      DispatchId: 'DIRECTORY',
      SenderOfficeId: ctx.officeId,
      RecipientOfficeId: officeByName[key] || '',
      RecipientName: name,
      IsCopyTo: isCopyTo ? 'TRUE' : 'FALSE',
      Status: 'Saved',
      ReceivedAt: '',
      RepliedAt: '',
      ReplyNote: '',
      ReplyFileId: '',
      ReplyFileUrl: '',
      DecisionBy: '',
      DecisionAt: '',
      DecisionNote: '',
      UpdatedAt: nowIso_()
    });
    added.push(row.RecipientName);
  });

  if (added.length) {
    logAudit_(ctx.email, ctx.officeId, 'RECIPIENT_DIRECTORY_ADD', 'DispatchRecipients', ctx.officeId, 'Added: ' + added.join(', ').slice(0, 180));
  }
  return {
    added: added,
    directory: buildRecipientDirectory_(readRecords_('DispatchRecipients'))
  };
}

function syncDraftRecipientsToDirectory_(ctx, addresseeText, copyToText) {
  const toNames = extractRecipientLines_(addresseeText);
  const copyNames = extractRecipientLines_(copyToText);
  if (toNames.length) saveRecipientDirectoryEntries_(ctx, toNames, false);
  if (copyNames.length) saveRecipientDirectoryEntries_(ctx, copyNames, true);
}

function saveRecipientsApi_(ctx, payload) {
  return withLock_(function () {
    const names = Array.isArray(payload.names)
      ? payload.names
      : extractRecipientLines_(payload.text || payload.name || '');
    if (!names.length) throw new Error('Enter at least one recipient name to save.');
    return saveRecipientDirectoryEntries_(ctx, names, !!payload.isCopyTo);
  });
}

function updateRecipientStatus_(ctx, payload) {
  return withLock_(function () {
    const rec = readRecords_('DispatchRecipients').find(function (r) { return r.RowId === payload.rowId; });
    if (!rec) throw new Error('Recipient tracking row not found.');
    if (rec.DispatchId === 'DIRECTORY') throw new Error('Directory entries cannot have a dispatch status.');

    const nextStatus = assertInList_(payload.status, ENUMS.RECIPIENT_STATUSES, 'status');
    const isSender = rec.SenderOfficeId === ctx.officeId;
    const isRecipient = rec.RecipientOfficeId === ctx.officeId;

    if ((nextStatus === 'Received' || nextStatus === 'Replied') && !isRecipient && !isDistrictAdmin_(ctx)) {
      throw new Error('Only the receiving office can mark this letter Received or Replied.');
    }
    if ((nextStatus === 'Accepted' || nextStatus === 'Returned') && !isSender && !isDistrictAdmin_(ctx)) {
      throw new Error('Only the sending office can Accept or Return a reply.');
    }

    const patch = { Status: nextStatus, UpdatedAt: nowIso_() };
    if (nextStatus === 'Received' && !rec.ReceivedAt) patch.ReceivedAt = nowIso_();
    if (nextStatus === 'Replied') {
      patch.RepliedAt = nowIso_();
      patch.ReplyNote = normalizeText_(payload.note);
      if (payload.file && payload.file.base64) {
        const parentOut = readRecords_('OutwardRegister').find(function (o) { return o.DispatchId === rec.DispatchId; });
        const intRow = parentOut && parentOut.InterventionId
          ? readRecords_('Interventions').find(function (i) { return i.InterventionId === parentOut.InterventionId; })
          : null;
        const folderId = intRow ? ensureInterventionFolder_(intRow.OfficeId, intRow.Name, intRow.DriveFolderId) : '';
        const uploaded = saveBase64ToFolder_(folderId, payload.file.name, payload.file.mimeType, payload.file.base64);
        patch.ReplyFileId = uploaded.fileId;
        patch.ReplyFileUrl = uploaded.fileUrl;
      }
    }
    if (nextStatus === 'Accepted' || nextStatus === 'Returned') {
      patch.DecisionBy = ctx.email;
      patch.DecisionAt = nowIso_();
      patch.DecisionNote = normalizeText_(payload.note);
    }
    const updated = updateRecordByKey_('DispatchRecipients', 'RowId', rec.RowId, patch);
    logAudit_(ctx.email, ctx.officeId, 'DISPATCH_STATUS', 'DispatchRecipients', rec.RowId, nextStatus);
    return updated;
  });
}

/* -------------------- Unified Search (Including Scanned OCR Text) -------------------- */

function searchOfficeArchive_(ctx, query) {
  const q = normalizeText_(query.q).toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  const from = normalizeText_(query.from);
  const to = normalizeText_(query.to);
  const interventionId = normalizeText_(query.interventionId);
  const typeFilter = normalizeText_(query.recordType);

  const intsById = {};
  readRecords_('Interventions').forEach(function (i) { intsById[i.InterventionId] = i.Name; });

  const hits = [];
  if (!typeFilter || typeFilter === 'inward') {
    readRecords_('InwardRegister').filter(function (r) { return r.OfficeId === ctx.officeId; }).forEach(function (r) {
      if (from && r.ReceivedDate < from) return;
      if (to && r.ReceivedDate > to) return;
      if (interventionId && r.InterventionId !== interventionId) return;
      const hay = [r.DiaryNo, r.LetterNo, r.SenderName, r.SenderOffice, r.Subject, intsById[r.InterventionId], r.ExtractedText].join(' ').toLowerCase();
      if (terms.length && !terms.every(function (t) { return hay.indexOf(t) !== -1; })) return;
      hits.push({
        type: 'inward',
        id: r.EntryId,
        number: r.DiaryNo,
        date: r.ReceivedDate,
        party: r.SenderOffice || r.SenderName,
        subject: r.Subject,
        intervention: intsById[r.InterventionId] || '',
        url: r.FileUrl,
        snippet: buildSnippet_(r.ExtractedText || r.Remarks, terms)
      });
    });
  }

  if (!typeFilter || typeFilter === 'outward') {
    readRecords_('OutwardRegister').filter(function (r) { return r.OfficeId === ctx.officeId; }).forEach(function (r) {
      if (from && r.DispatchDate < from) return;
      if (to && r.DispatchDate > to) return;
      if (interventionId && r.InterventionId !== interventionId) return;
      const hay = [r.DispatchNo, r.RefNo, r.Format, r.Subject, intsById[r.InterventionId], r.ExtractedText, r.BodyText].join(' ').toLowerCase();
      if (terms.length && !terms.every(function (t) { return hay.indexOf(t) !== -1; })) return;
      hits.push({
        type: 'outward',
        id: r.DispatchId,
        number: r.DispatchNo,
        date: r.DispatchDate,
        party: r.Format,
        subject: r.Subject,
        intervention: intsById[r.InterventionId] || '',
        url: r.PdfUrl,
        snippet: buildSnippet_(r.ExtractedText || r.BodyText || r.Summary, terms)
      });
    });
  }

  return hits.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }).slice(0, 200);
}

function buildSnippet_(text, terms) {
  const s = normalizeText_(text).replace(/\s+/g, ' ');
  if (!s) return '';
  if (!terms || !terms.length) return s.slice(0, 140);
  const lower = s.toLowerCase();
  const pos = lower.indexOf(terms[0]);
  if (pos === -1) return s.slice(0, 140);
  const start = Math.max(0, pos - 40);
  const end = Math.min(s.length, pos + 110);
  return (start > 0 ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '');
}

/* -------------------- Office / Intervention / People Admin -------------------- */

function saveOfficeLetterhead_(ctx, payload) {
  return withLock_(function () {
    const targetId = normalizeText_(payload.officeId || ctx.officeId);
    if (targetId !== ctx.officeId && !isDistrictAdmin_(ctx)) {
      throw new Error('Only district administrators can edit another office.');
    }
    requireRole_(ctx, ['Admin', 'Officer']);
    const existing = readRecords_('Offices').find(function (o) { return o.OfficeId === targetId; });
    if (!existing) throw new Error('Office not found.');

    const patch = {
      PrimaryColor: safeHexColor_(payload.primaryColor, existing.PrimaryColor || '#132a2e'),
      AccentColor: safeHexColor_(payload.accentColor, existing.AccentColor || '#b5452e'),
      LetterheadTitle: payload.letterheadTitle !== undefined ? normalizeText_(payload.letterheadTitle) : existing.LetterheadTitle,
      LetterheadSubtitle: payload.letterheadSubtitle !== undefined ? normalizeText_(payload.letterheadSubtitle) : existing.LetterheadSubtitle,
      Address: payload.address !== undefined ? normalizeText_(payload.address) : existing.Address,
      Phone: payload.phone !== undefined ? normalizeText_(payload.phone) : existing.Phone,
      Email: payload.email !== undefined ? (payload.email ? normalizeEmail_(payload.email) : '') : existing.Email,
      LogoUrl: payload.logoUrl !== undefined ? safeAssetUrl_(payload.logoUrl) : existing.LogoUrl,
      LetterheadUrl: payload.letterheadUrl !== undefined ? safeAssetUrl_(payload.letterheadUrl) : (existing.LetterheadUrl || ''),
      UpdatedAt: nowIso_()
    };

    if (payload.officeName !== undefined) {
      const nextName = normalizeText_(payload.officeName);
      if (!nextName) throw new Error('Office name cannot be empty.');
      patch.OfficeName = nextName;
    }
    if (payload.shortName !== undefined) {
      const nextShort = normalizeText_(payload.shortName);
      if (!nextShort) throw new Error('Short name cannot be empty.');
      patch.ShortName = nextShort;
    }
    if (payload.code !== undefined) {
      patch.Code = normalizeRegNo_(payload.code) || existing.Code;
    }
    if (payload.blockName !== undefined) {
      patch.BlockName = normalizeText_(payload.blockName) || existing.BlockName;
    }

    const updated = updateRecordByKey_('Offices', 'OfficeId', targetId, patch);
    if (patch.OfficeName || patch.ShortName) invalidatePublicCache_();
    logAudit_(ctx.email, targetId, 'OFFICE_DETAILS_UPDATE', 'Offices', targetId, 'Updated office details / letterhead');
    return updated;
  });
}

function uploadOfficeAsset_(ctx, payload) {
  return withLock_(function () {
    const targetId = normalizeText_(payload.officeId || ctx.officeId);
    if (targetId !== ctx.officeId && !isDistrictAdmin_(ctx)) {
      throw new Error('Only district administrators can upload branding for another office.');
    }
    requireRole_(ctx, ['Admin', 'Officer']);
    const office = readRecords_('Offices').find(function (o) { return o.OfficeId === targetId; });
    if (!office) throw new Error('Office not found.');

    const assetType = payload.assetType === 'letterhead' ? 'letterhead' : 'logo';
    const mime = normalizeText_(payload.mimeType || 'image/png').toLowerCase();
    if (['image/png', 'image/jpeg', 'image/webp'].indexOf(mime) === -1) {
      throw new Error('Upload a PNG, JPG, or WebP image for the ' + assetType + '.');
    }
    if (!payload.base64) throw new Error('Select an image file first.');
    const cleanB64 = String(payload.base64).replace(/^data:[^;]+;base64,/, '').trim();
    const bytes = Utilities.base64Decode(cleanB64);
    if (bytes.length > 5 * 1024 * 1024) {
      throw new Error('Image exceeds the 5 MB limit.');
    }

    const ext = mime === 'image/png' ? '.png' : (mime === 'image/webp' ? '.webp' : '.jpg');
    const safeSlug = String(office.Code || targetId).replace(/[^A-Za-z0-9_-]+/g, '_');
    const fileName = safeSlug + '_' + assetType + '_' + Date.now() + ext;

    let folderId = office.DriveFolderId;
    let folder = null;
    if (folderId) {
      try { folder = DriveApp.getFolderById(folderId); } catch (e) { folder = null; }
    }
    if (!folder) {
      const rootFolder = DriveApp.getFolderById(getProp_('ROOT_FOLDER_ID'));
      const officesRoot = getOrCreateFolder_(rootFolder, 'Offices');
      folder = getOrCreateFolder_(officesRoot, office.ShortName || office.OfficeName || targetId);
      updateRecordByKey_('Offices', 'OfficeId', targetId, { DriveFolderId: folder.getId(), UpdatedAt: nowIso_() });
    }

    const blob = Utilities.newBlob(bytes, mime, fileName);
    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) { /* Workspace policy may restrict link sharing; PDF export still reads via DriveApp */ }

    const width = assetType === 'letterhead' ? 1600 : 400;
    const url = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(file.getId()) + '&sz=w' + width;
    const patch = { UpdatedAt: nowIso_() };
    if (assetType === 'letterhead') patch.LetterheadUrl = url;
    else patch.LogoUrl = url;

    const updated = updateRecordByKey_('Offices', 'OfficeId', targetId, patch);
    logAudit_(ctx.email, targetId, 'OFFICE_ASSET_UPLOAD', 'Offices', targetId, 'Uploaded ' + assetType + ': ' + fileName);
    return { assetType: assetType, fileId: file.getId(), url: url, office: updated };
  });
}

function saveIntervention_(ctx, payload) {
  return withLock_(function () {
    requireRole_(ctx, ['Admin', 'Officer']);
    const name = normalizeText_(payload.name);
    if (!name) throw new Error('Intervention name is required.');
    const folderId = ensureInterventionFolder_(ctx.officeId, name, payload.driveFolderId || '');
    const record = {
      InterventionId: payload.interventionId || newId_('int'),
      OfficeId: ctx.officeId,
      Code: normalizeRegNo_(payload.code || name.slice(0, 6)),
      Name: name,
      CoordinatorEmail: normalizeEmail_(payload.coordinatorEmail),
      CoordinatorName: normalizeText_(payload.coordinatorName),
      AssistantEmail: normalizeEmail_(payload.assistantEmail),
      AssistantName: normalizeText_(payload.assistantName),
      DriveFolderId: folderId,
      Description: normalizeText_(payload.description),
      Active: 'TRUE',
      UpdatedAt: nowIso_()
    };
    const saved = payload.interventionId
      ? updateRecordByKey_('Interventions', 'InterventionId', payload.interventionId, record)
      : appendRecord_('Interventions', record);
    logAudit_(ctx.email, ctx.officeId, 'INTERVENTION_SAVE', 'Interventions', saved.InterventionId, name);
    return saved;
  });
}

function addPersonMembership_(ctx, payload) {
  return withLock_(function () {
    requireRole_(ctx, ['Admin']);
    const email = normalizeEmail_(payload.email);
    const fullName = normalizeText_(payload.fullName);
    const role = assertInList_(payload.role || 'Clerk', ENUMS.ROLES, 'role');
    const officeId = normalizeText_(payload.officeId) || ctx.officeId;
    if (!isValidEmail_(email)) throw new Error('Enter a valid email address.');
    if (!fullName) throw new Error('Full name is required.');

    let person = readRecords_('People').find(function (p) { return normalizeEmail_(p.Email) === email; });
    if (!person) {
      person = appendRecord_('People', {
        PersonId: newId_('usr'),
        FullName: fullName,
        Email: email,
        Phone: normalizeText_(payload.phone),
        Designation: normalizeText_(payload.titleAtOffice || role),
        Active: 'TRUE',
        CreatedAt: nowIso_(),
        UpdatedAt: nowIso_()
      });
    }

    const existing = readRecords_('Memberships').find(function (m) {
      return normalizeEmail_(m.Email) === email && m.OfficeId === officeId;
    });
    if (existing) throw new Error(email + ' is already a member of this office.');

    const mem = appendRecord_('Memberships', {
      MembershipId: newId_('mem'),
      PersonId: person.PersonId,
      Email: email,
      OfficeId: officeId,
      Role: role,
      TitleAtOffice: normalizeText_(payload.titleAtOffice || role),
      IsPrimary: toBool_(payload.isPrimary) ? 'TRUE' : 'FALSE',
      CanApproveDraft: toBool_(payload.canApproveDraft) || normalizeAppRole_(role) === 'Publisher' || normalizeAppRole_(role) === 'Administrator' ? 'TRUE' : 'FALSE',
      Active: 'TRUE',
      AddedAt: nowIso_()
    });
    logAudit_(ctx.email, officeId, 'MEMBER_ADD', 'Memberships', mem.MembershipId, email + ' as ' + role);
    return { person: person, membership: mem };
  });
}

function checkEmailAccess_(ctx, targetEmail) {
  requireRole_(ctx, ['Administrator']);
  const email = normalizeEmail_(targetEmail);
  if (!isValidEmail_(email)) throw new Error('Enter a valid email address.');

  const resolved = getActiveMembershipsForEmail_(email);
  if (!resolved.person || !resolved.memberships.length) {
    return {
      email: email,
      canSignIn: false,
      summary: email + ' cannot sign in right now because it is not registered with any active office in Staff.',
      offices: []
    };
  }

  const parts = [];
  const offices = resolved.memberships.map(function (m) {
    const appRole = normalizeAppRole_(m.role) || m.role;
    const isDiary = isDiaryClerkFor_(resolved.person, m);
    const isDespatch = isDespatchClerkFor_(resolved.person, m);
    const flags = [];
    if (isDiary) flags.push('Diary Clerk');
    if (isDespatch) flags.push('Despatch Clerk');
    parts.push(m.shortName + ': ' + appRole + (flags.length ? ' (' + flags.join(', ') + ')' : ''));
    return {
      officeId: m.officeId,
      officeName: m.shortName,
      role: m.role,
      appRole: appRole,
      isDiaryClerk: isDiary,
      isDespatchClerk: isDespatch
    };
  });

  const owner = isWebsiteOwner_(email);
  const roleNames = Array.from(new Set(offices.map(function (o) { return o.appRole; }))).join(', ');
  let summary = resolved.person.FullName + ' (' + email + ') can sign in with access as ' + roleNames + '. Offices: ' + parts.join('; ') + '.';
  if (owner) summary += ' Also has Website Owner tools access.';

  return {
    email: email,
    canSignIn: true,
    isWebsiteOwner: owner,
    summary: summary,
    offices: offices
  };
}

/* -------------------- Public Circulars Feed Projection -------------------- */

function buildPublicPayload_() {
  const officesById = {};
  readRecords_('Offices').forEach(function (o) {
    officesById[o.OfficeId] = o.ShortName || o.OfficeName;
  });
  const intsById = {};
  readRecords_('Interventions').forEach(function (i) { intsById[i.InterventionId] = i.Name; });

  const docsFeed = buildDocsForPublicFeed_();
  const docs = docsFeed.documents.slice();
  readRecords_('OutwardRegister')
    .filter(function (o) { return o.Visibility === 'Public'; })
    .forEach(function (o) {
      docs.push({
        id: o.DispatchId,
        docNo: '',
        serial: o.DispatchNo,
        title: o.Subject,
        office: officesById[o.OfficeId] || o.OfficeId,
        format: o.Format,
        category: o.Format,
        intervention: intsById[o.InterventionId] || '',
        coordinator: '',
        issueDate: formatDateDisplay_(o.DispatchDate),
        issueDateIso: o.DispatchDate,
        uploadedAt: o.CreatedAt || '',
        uploadedDateIso: String(o.CreatedAt || o.DispatchDate || '').slice(0, 10),
        refNo: o.RefNo,
        summary: o.Summary || buildSnippet_(o.BodyText, []),
        viewUrl: safeDriveUrl_(o.PdfUrl),
        downloadUrl: o.DriveFileId ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(o.DriveFileId) : '',
        enclosures: [],
        replies: [],
        searchChildNos: '',
        likesCount: 0
      });
    });

  readRecords_('InwardRegister')
    .filter(function (r) { return r.Visibility === 'Public'; })
    .forEach(function (r) {
      docs.push({
        id: r.EntryId,
        docNo: '',
        serial: r.DiaryNo,
        title: r.Subject,
        office: officesById[r.OfficeId] || r.OfficeId,
        format: 'Circular',
        category: 'Circulars & Instructions',
        intervention: intsById[r.InterventionId] || '',
        coordinator: '',
        issueDate: formatDateDisplay_(r.LetterDate || r.ReceivedDate),
        issueDateIso: r.LetterDate || r.ReceivedDate,
        uploadedAt: r.CreatedAt || '',
        uploadedDateIso: String(r.CreatedAt || r.ReceivedDate || '').slice(0, 10),
        refNo: r.LetterNo,
        summary: buildSnippet_(r.Remarks || r.ExtractedText, []),
        viewUrl: safeDriveUrl_(r.FileUrl),
        downloadUrl: r.DriveFileId ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(r.DriveFileId) : '',
        enclosures: [],
        replies: [],
        searchChildNos: '',
        likesCount: 0
      });
    });

  docs.sort(function (a, b) { return String(b.issueDateIso || b.uploadedDateIso || '').localeCompare(String(a.issueDateIso || a.uploadedDateIso || '')); });
  return {
    district: APP_CONFIG.DISTRICT,
    updatedAt: nowIso_(),
    offices: Object.keys(officesById).map(function (id) { return { id: id, name: officesById[id] }; }),
    documents: docs,
    withdrawnIds: docsFeed.withdrawnIds || []
  };
}
