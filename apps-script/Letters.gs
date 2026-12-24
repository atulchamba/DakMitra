/**
 * DakMitra — My Letters Action Workflow, ATR, History & Messaging (Phase 3)
 *
 * Exact state machine:
 *   Assigned -> Not my subject -> (reassign) Assigned
 *   Assigned / Returned -> Action taken -> (review) Closed | Returned
 * Administrators may act in place of either person.
 * Work is ALWAYS saved even if Google's daily email quota is reached.
 */

const PRIORITY_RANK_ = {
  'Most Immediate': 1,
  'Immediate': 2,
  'Urgent': 3,
  'Time-bound': 4,
  'Ordinary': 5
};

/* -------------------- Utilities: Ranges, Issue-By & WhatsApp -------------------- */

function parseDocNumberRanges_(rawInput, maxItems) {
  const cap = maxItems || 50;
  const text = normalizeText_(rawInput);
  if (!text) return [];
  const tokens = text.split(/[,;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  const out = [];
  const seen = {};
  const push = function (v) {
    const clean = String(v).toUpperCase();
    if (!seen[clean] && out.length < cap) {
      seen[clean] = true;
      out.push(clean);
    }
  };

  tokens.forEach(function (tok) {
    const rangeMatch = tok.match(/^#?(\d+)\s*[-–to]+\s*#?(\d+)$/i);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (isFinite(start) && isFinite(end) && end >= start && (end - start) <= 100) {
        for (let i = start; i <= end; i++) push(String(i));
        return;
      }
    }
    const single = tok.replace(/^(?:#|no\.?\s*)/i, '').trim();
    if (/^\d+(?:\.\d+)?(?:-[A-Za-z]+)?$/.test(single)) {
      push(single);
    }
  });
  return out;
}

function resolveDocNumbersForUser_(ctx, rawInput) {
  const requested = parseDocNumberRanges_(rawInput, 50);
  const allDocs = readRecords_('Documents').filter(function (d) { return !toBool_(d.IsDeleted); });
  const byNo = {};
  allDocs.forEach(function (d) { byNo[String(d.DocNo || '').toUpperCase()] = d; });

  const found = [];
  const missing = [];
  const forbidden = [];
  requested.forEach(function (no) {
    const doc = byNo[no];
    if (!doc) {
      missing.push('#' + no);
      return;
    }
    if (!canUserViewDocument_(ctx, doc)) {
      forbidden.push('#' + no);
      return;
    }
    found.push({ docId: doc.DocId, docNo: doc.DocNo, subject: doc.Subject, fileUrl: doc.FileUrl });
  });
  return { requested: requested, found: found, missing: missing, forbidden: forbidden };
}

function normalizeWaPhone_(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return '91' + digits;
  if (digits.length === 11 && digits.charAt(0) === '0' && /^[6-9]/.test(digits.slice(1))) return '91' + digits.slice(1);
  if (digits.length === 12 && digits.slice(0, 2) === '91' && /^[6-9]/.test(digits.slice(2))) return digits;
  return '';
}

function buildWhatsAppLink_(phone, text) {
  const wa = normalizeWaPhone_(phone);
  if (!wa) return '';
  return 'https://wa.me/' + wa + '?text=' + encodeURIComponent(String(text || '').slice(0, 1200));
}

function computeIssueByDate_(priority, approvedDate) {
  const now = approvedDate ? new Date(approvedDate) : new Date();
  let istHour = 12;
  let baseIso = todayDateIso_();
  try {
    istHour = parseInt(Utilities.formatDate(now, APP_CONFIG.TIME_ZONE, 'H'), 10);
    baseIso = Utilities.formatDate(now, APP_CONFIG.TIME_ZONE, 'yyyy-MM-dd');
  } catch (e) { /* test fallback */ }
  if (priority === 'Most Immediate' || priority === 'Immediate' || priority === 'Time-bound') {
    return istHour < 15 ? baseIso : addDaysIso_(baseIso, 1);
  }
  if (priority === 'Urgent') return addDaysIso_(baseIso, 1);
  return addDaysIso_(baseIso, 3);
}

function sendSafeLetterEmail_(toEmail, subject, body) {
  const clean = normalizeEmail_(toEmail);
  if (!isValidEmail_(clean)) return { sent: false, reason: 'No valid email address.' };
  try {
    if (MailApp.getRemainingDailyQuota() <= 0) {
      return { sent: false, reason: 'Daily email quota reached. Saved safely — reminder will retry.' };
    }
    MailApp.sendEmail({ to: clean, subject: subject, body: body });
    return { sent: true, reason: '' };
  } catch (err) {
    return { sent: false, reason: 'Could not send email (' + cleanError_(err) + '). Saved safely.' };
  }
}

function appendLetterHistory_(actionId, docId, eventType, actorEmail, actorName, note, extra) {
  const ex = extra || {};
  const existing = readRecords_('LetterHistory').filter(function (h) { return h.ActionId === actionId; });
  const stepNo = String(existing.length + 1);
  return appendRecord_('LetterHistory', {
    HistoryId: newId_('lh'),
    ActionId: actionId,
    DocId: docId || '',
    StepNo: stepNo,
    EventType: eventType,
    ActorEmail: actorEmail || '',
    ActorName: actorName || '',
    Note: String(note || '').slice(0, 2000),
    VerbalOrders: String(ex.verbalOrders || '').slice(0, 300),
    DelayReason: String(ex.delayReason || '').slice(0, 600),
    LetterDocNos: String(ex.letterDocNos || ''),
    AttachedDocNos: String(ex.attachedDocNos || ''),
    Visibility: ex.visibility || 'Private',
    CreatedAt: nowIso_()
  });
}

function sortLetterActions_(a, b) {
  const ao = a.overdue ? 0 : 1;
  const bo = b.overdue ? 0 : 1;
  if (ao !== bo) return ao - bo;
  const ap = PRIORITY_RANK_[a.Priority] || 9;
  const bp = PRIORITY_RANK_[b.Priority] || 9;
  if (ap !== bp) return ap - bp;
  return String(a.DueDate || '9999-99-99').localeCompare(String(b.DueDate || '9999-99-99'));
}

function findPersonByEmailOrId_(emailOrId) {
  const key = normalizeText_(emailOrId);
  if (!key) return null;
  const low = key.toLowerCase();
  return readRecords_('People').find(function (p) {
    return toBool_(p.Active) && (p.PersonId === key || normalizeEmail_(p.Email) === low);
  }) || null;
}

function buildWaPrompt_(person, message, roleLabel) {
  if (!person) return null;
  const url = buildWhatsAppLink_(person.Phone, message);
  if (!url) return null;
  return { name: person.FullName, role: roleLabel || '', url: url };
}

/* -------------------- State Machine Actions -------------------- */

function assignLetterForAction_(ctx, payload) {
  requireRole_(ctx, ['Publisher', 'Administrator']);
  const docId = normalizeText_(payload.docId);
  const doc = docId ? readRecords_('Documents').find(function (d) { return d.DocId === docId && !toBool_(d.IsDeleted); }) : null;
  const subject = normalizeText_(payload.subject || (doc && doc.Subject));
  if (!subject) throw new Error('Choose a document or enter the letter subject.');

  const coord = findPersonByEmailOrId_(payload.coordinatorId || payload.coordinatorEmail);
  if (!coord) throw new Error('Select a valid coordinator from Staff.');

  const priority = assertInList_(payload.priority || 'Ordinary', ENUMS.PRIORITIES, 'priority');
  const suggestedDays = ENUMS.ACTION_PRIORITY_DAYS[priority] || 0;
  const dueDate = normalizeText_(payload.dueDate) || addDaysIso_(todayDateIso_(), suggestedDays);
  if (!dueDate) throw new Error('Due date is required.');

  const diaryNo = normalizeText_(payload.diaryNo);
  const receivedOn = normalizeText_(payload.receivedOn) || todayDateIso_();
  const receivedBy = normalizeText_(payload.receivedBy) || 'Email';
  const year = receivedOn.slice(0, 4) || currentYearStr_();

  const created = withLock_(function () {
    // Prevent assigning same document twice to same coordinator while unfinished
    if (docId) {
      const dup = readRecords_('LetterActions').find(function (a) {
        return a.DocId === docId &&
          normalizeEmail_(a.CoordinatorEmail) === normalizeEmail_(coord.Email) &&
          a.State !== 'Closed';
      });
      if (dup) {
        throw new Error('This document is already assigned to ' + coord.FullName + ' (state: ' + dup.State + '). Close it before assigning again.');
      }
    }

    if (diaryNo) {
      assertUniqueRegisterNo_('DiaryRegister', ctx.officeId, year, 'DiaryNo', diaryNo, '', '');
      appendRecord_('DiaryRegister', {
        DiaryId: newId_('dry'),
        OfficeId: ctx.officeId,
        Year: year,
        DiaryNo: normalizeRegNo_(diaryNo),
        Kind: toBool_(payload.isDO) ? 'Time-bound / D.O.' : 'General',
        ReceivedOn: receivedOn,
        Mode: receivedBy,
        DocId: docId,
        DocNo: doc ? doc.DocNo : '',
        LetterNo: doc ? doc.RefNo : normalizeText_(payload.letterNo),
        LetterDate: doc ? doc.IssueDate : '',
        FromSender: doc ? doc.Sender : normalizeText_(payload.sender),
        Subject: subject,
        MarkedTo: coord.FullName,
        CreatedBy: ctx.email,
        CreatedAt: nowIso_(),
        UpdatedAt: nowIso_()
      });
    }

    const stamp = nowIso_();
    const row = appendRecord_('LetterActions', {
      ActionId: newId_('act'),
      DocId: docId,
      DocNo: doc ? doc.DocNo : '',
      OfficeId: ctx.officeId,
      Kind: 'Action',
      Subject: subject,
      CoordinatorId: coord.PersonId,
      CoordinatorEmail: normalizeEmail_(coord.Email),
      CoordinatorName: coord.FullName,
      AssignedById: ctx.person.PersonId,
      AssignedByEmail: ctx.email,
      AssignedByName: ctx.person.FullName,
      DiaryNo: diaryNo ? normalizeRegNo_(diaryNo) : '',
      ReceivedOn: receivedOn,
      ReceivedBy: receivedBy,
      IsDO: toBool_(payload.isDO) ? 'TRUE' : 'FALSE',
      Priority: priority,
      DueDate: dueDate,
      AssignNote: normalizeText_(payload.note).slice(0, 1500),
      State: 'Assigned',
      ReceiptWarning: '',
      ReceiptWarningNote: '',
      AtrSummary: '',
      VerbalOrders: '',
      DelayReason: '',
      AttachedDocNos: '',
      ReplyDocIds: '',
      NoLetterToAttach: 'FALSE',
      EmailPending: 'FALSE',
      LastReminderAt: '',
      ClosedAt: '',
      CreatedAt: stamp,
      UpdatedAt: stamp
    });
    appendLetterHistory_(row.ActionId, docId, 'Assigned', ctx.email, ctx.person.FullName, payload.note || 'Marked for action', {});
    logAudit_(ctx.email, ctx.officeId, 'LETTER_ASSIGN', 'LetterActions', row.ActionId, subject + ' -> ' + coord.Email);
    return row;
  });

  const msgText = 'DakMitra: Action needed (' + priority + ', due ' + formatDateDisplay_(dueDate) + ')\n' +
    (created.DocNo ? 'Doc #' + created.DocNo + ' · ' : '') + (created.DiaryNo ? 'Diary ' + created.DiaryNo + ' · ' : '') +
    subject + (payload.note ? '\nOrders: ' + payload.note : '');
  let emailNote = 'Skipped email (assigned to yourself).';
  if (normalizeEmail_(coord.Email) !== normalizeEmail_(ctx.email)) {
    const mail = sendSafeLetterEmail_(coord.Email, '[DakMitra] Action Needed: ' + subject, msgText + '\n\nPlease sign in to DakMitra to report ATR.');
    emailNote = mail.sent ? ('Emailed ' + coord.Email + '.') : mail.reason;
    if (!mail.sent) {
      withLock_(function () {
        updateRecordByKey_('LetterActions', 'ActionId', created.ActionId, { EmailPending: 'TRUE' });
      });
    }
  }
  const wa = buildWaPrompt_(coord, msgText, 'Coordinator');
  return {
    action: created,
    emailStatus: emailNote,
    whatsapp: wa ? [wa] : [],
    message: 'Assigned to ' + coord.FullName + '. ' + emailNote
  };
}

function reportReceiptProblem_(ctx, payload) {
  const actionId = normalizeText_(payload.actionId);
  const problem = assertInList_(normalizeText_(payload.problem), ENUMS.RECEIPT_PROBLEMS, 'problem');
  const note = normalizeText_(payload.note).slice(0, 1000);
  if (problem === 'Not my subject' && !note) {
    throw new Error('Please write a short reason when marking "Not my subject".');
  }

  const row = readRecords_('LetterActions').find(function (a) { return a.ActionId === actionId; });
  if (!row) throw new Error('Letter action not found.');
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const isCoord = normalizeEmail_(row.CoordinatorEmail) === normalizeEmail_(ctx.email);
  if (!isCoord && appRole !== 'Administrator') {
    throw new Error('Only the assigned coordinator or an Administrator can report a receipt problem.');
  }

  const patch = problem === 'Not my subject'
    ? { State: 'Not my subject', ReceiptWarning: problem, ReceiptWarningNote: note, UpdatedAt: nowIso_() }
    : { ReceiptWarning: problem, ReceiptWarningNote: note, UpdatedAt: nowIso_() };

  const updated = withLock_(function () {
    const u = updateRecordByKey_('LetterActions', 'ActionId', actionId, patch);
    appendLetterHistory_(actionId, row.DocId, 'Problem: ' + problem, ctx.email, ctx.person.FullName, note || problem, {});
    logAudit_(ctx.email, ctx.officeId, 'LETTER_PROBLEM', 'LetterActions', actionId, problem);
    return u;
  });

  const assigner = findPersonByEmailOrId_(row.AssignedByEmail);
  const msg = 'DakMitra: Receipt problem (' + problem + ')\n' + row.Subject + (note ? '\nNote: ' + note : '');
  const mail = sendSafeLetterEmail_(row.AssignedByEmail, '[DakMitra] Receipt Problem: ' + row.Subject, msg);
  const wa = buildWaPrompt_(assigner, msg, 'Assigning officer');
  return {
    action: updated,
    whatsapp: wa ? [wa] : [],
    message: (problem === 'Not my subject' ? 'Sent back as "Not my subject".' : 'Warning added on letter: ' + problem + '.') + ' ' + (mail.sent ? 'Emailed assigning officer.' : mail.reason)
  };
}

function reassignLetter_(ctx, payload) {
  const actionId = normalizeText_(payload.actionId);
  const row = readRecords_('LetterActions').find(function (a) { return a.ActionId === actionId; });
  if (!row) throw new Error('Letter action not found.');
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (normalizeEmail_(row.AssignedByEmail) !== normalizeEmail_(ctx.email) && appRole !== 'Administrator') {
    throw new Error('Only the assigning officer or an Administrator can mark this letter to another coordinator.');
  }
  const coord = findPersonByEmailOrId_(payload.coordinatorId || payload.coordinatorEmail);
  if (!coord) throw new Error('Select a valid coordinator from Staff.');
  const dueDate = normalizeText_(payload.dueDate) || row.DueDate || addDaysIso_(todayDateIso_(), 5);
  const note = normalizeText_(payload.note).slice(0, 1500);

  const updated = withLock_(function () {
    const u = updateRecordByKey_('LetterActions', 'ActionId', actionId, {
      CoordinatorId: coord.PersonId,
      CoordinatorEmail: normalizeEmail_(coord.Email),
      CoordinatorName: coord.FullName,
      DueDate: dueDate,
      AssignNote: note || row.AssignNote,
      State: 'Assigned',
      ReceiptWarning: '',
      ReceiptWarningNote: '',
      UpdatedAt: nowIso_()
    });
    appendLetterHistory_(actionId, row.DocId, 'Reassigned', ctx.email, ctx.person.FullName, 'Marked to ' + coord.FullName + (note ? ': ' + note : ''), {});
    return u;
  });

  const msg = 'DakMitra: Letter marked to you (due ' + formatDateDisplay_(dueDate) + ')\n' + row.Subject + (note ? '\nOrders: ' + note : '');
  const mail = sendSafeLetterEmail_(coord.Email, '[DakMitra] Action Needed: ' + row.Subject, msg);
  const wa = buildWaPrompt_(coord, msg, 'Coordinator');
  return { action: updated, whatsapp: wa ? [wa] : [], message: 'Reassigned to ' + coord.FullName + '. ' + (mail.sent ? 'Emailed coordinator.' : mail.reason) };
}

function reportLetterAtr_(ctx, payload) {
  const actionId = normalizeText_(payload.actionId);
  const row = readRecords_('LetterActions').find(function (a) { return a.ActionId === actionId; });
  if (!row) throw new Error('Letter action not found.');
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const isCoord = normalizeEmail_(row.CoordinatorEmail) === normalizeEmail_(ctx.email);
  if (!isCoord && appRole !== 'Administrator') {
    throw new Error('Only the assigned coordinator or an Administrator can report ATR.');
  }
  if (row.State !== 'Assigned' && row.State !== 'Returned') {
    throw new Error('ATR can only be reported when state is Assigned or Returned (current: ' + row.State + ').');
  }

  const summary = normalizeText_(payload.atrSummary).slice(0, 2000);
  if (!summary) throw new Error('Please describe what action was taken (ATR).');

  const delayReason = normalizeText_(payload.delayReason).slice(0, 600);
  const overdueNow = isOverdue_(row.DueDate, row.State, ['Closed']);
  if (overdueNow && !delayReason) {
    throw new Error('This letter is overdue. Please enter the reason for the delay.');
  }

  const attachedInfo = resolveDocNumbersForUser_(ctx, payload.attachedDocNos || '');
  const attachedNosStr = attachedInfo.found.map(function (d) { return '#' + d.docNo; }).join(', ');

  // Optional up to 6 reply letter files saved as Private + Draft under parent doc
  const filesInput = Array.isArray(payload.letterFiles) ? payload.letterFiles.slice(0, 6) : [];
  const replyNos = [];
  const replyIds = [];
  const folder = filesInput.length ? resolveDriveFolderForDoc_('Private', 'Draft', '') : null;
  filesInput.forEach(function (lf) {
    if (!lf || !lf.base64) return;
    const saved = saveValidatedDocFile_(folder, lf.name, lf.mimeType, lf.base64, lf.name);
    const repDoc = withLock_(function () {
      const repNo = row.DocNo ? nextReplyDocNo_(row.DocNo) : nextWholeDocNo_();
      const stamp = nowIso_();
      const rec = appendRecord_('Documents', {
        DocId: newId_('doc'),
        DocNo: repNo,
        ParentDocId: row.DocId || '',
        RecordKind: 'Reply',
        OfficeId: row.OfficeId,
        Subject: normalizeText_(lf.addressee ? (lf.kind + ' — ' + lf.addressee) : (lf.subject || row.Subject)),
        FileName: saved.fileName,
        Category: 'Government Letters',
        RefNo: normalizeText_(lf.refNo),
        IssueDate: todayDateIso_(),
        AddressedTo: normalizeText_(lf.addressee),
        Sender: ctx.person.FullName,
        InterventionId: '',
        CoordinatorEmail: row.CoordinatorEmail,
        CoordinatorName: row.CoordinatorName,
        Description: summary.slice(0, 500),
        Visibility: 'Private',
        PubState: 'Draft',
        VisibleFrom: '',
        VisibleUntil: '',
        AllowedGroups: 'Staff',
        AlternateUrl: '',
        DriveFileId: saved.fileId,
        FileUrl: saved.fileUrl,
        MimeType: normalizeText_(lf.mimeType).toLowerCase(),
        FileSize: String(saved.fileSize),
        NeedsReview: 'FALSE',
        UploadedByName: ctx.person.FullName,
        UploadedByEmail: ctx.email,
        UploadedAt: stamp,
        IsDeleted: 'FALSE',
        UpdatedAt: stamp
      });
      return rec;
    });
    replyNos.push(repDoc.DocNo);
    replyIds.push(repDoc.DocId);
  });

  const emailDespatch = payload.emailDespatchClerk !== false && toBool_(payload.emailDespatchClerk !== false);
  const updated = withLock_(function () {
    const stamp = nowIso_();
    const u = updateRecordByKey_('LetterActions', 'ActionId', actionId, {
      State: 'Action taken',
      ReceiptWarning: '',
      ReceiptWarningNote: '',
      AtrSummary: summary,
      VerbalOrders: normalizeText_(payload.verbalOrders).slice(0, 300),
      DelayReason: delayReason,
      AttachedDocNos: attachedNosStr,
      ReplyDocIds: replyIds.join(','),
      NoLetterToAttach: toBool_(payload.noLetterToAttach) ? 'TRUE' : 'FALSE',
      UpdatedAt: stamp
    });
    appendLetterHistory_(actionId, row.DocId, 'Action taken (ATR)', ctx.email, ctx.person.FullName, summary, {
      verbalOrders: payload.verbalOrders,
      delayReason: delayReason,
      letterDocNos: replyNos.join(', '),
      attachedDocNos: attachedNosStr
    });
    if (emailDespatch && !toBool_(payload.noLetterToAttach)) {
      appendRecord_('DespatchRegister', {
        DespatchId: newId_('dsp'),
        OfficeId: row.OfficeId,
        Year: currentYearStr_(),
        DespatchNo: '',
        OfficePrefix: '',
        DocId: row.DocId,
        DocNo: row.DocNo,
        ActionId: actionId,
        LetterNo: '',
        Subject: row.Subject,
        AddressedTo: '',
        Priority: row.Priority,
        ApprovedBy: '',
        ApprovedAt: '',
        IssueByDate: '',
        IssuedOn: '',
        Mode: '',
        IssuedBy: '',
        SoftCopyFileId: '',
        SoftCopyUrl: '',
        SignedFileId: '',
        SignedUrl: '',
        Status: 'Pending approval',
        CreatedAt: stamp,
        UpdatedAt: stamp
      });
    }
    logAudit_(ctx.email, ctx.officeId, 'LETTER_ATR', 'LetterActions', actionId, 'ATR reported');
    return u;
  });

  const waList = [];
  const assigner = findPersonByEmailOrId_(row.AssignedByEmail);
  const revMsg = 'DakMitra: ATR reported for review\n' + row.Subject + '\nDone: ' + summary.slice(0, 220);
  const revMail = sendSafeLetterEmail_(row.AssignedByEmail, '[DakMitra] ATR Ready for Review: ' + row.Subject, revMsg);
  const wa1 = buildWaPrompt_(assigner, revMsg, 'Reviewing officer');
  if (wa1) waList.push(wa1);

  if (emailDespatch && !toBool_(payload.noLetterToAttach)) {
    const clerkEmail = findClerkEmailByKeyword_('despatch', row.OfficeId);
    if (clerkEmail && clerkEmail !== normalizeEmail_(ctx.email)) {
      sendSafeLetterEmail_(clerkEmail, '[DakMitra] Draft Ready for Despatch: ' + row.Subject, 'ATR has been reported and entered in the Despatch Register (awaiting approval).');
      const clerkPerson = findPersonByEmailOrId_(clerkEmail);
      const wa2 = buildWaPrompt_(clerkPerson, 'DakMitra: Despatch number may be needed soon for "' + row.Subject + '"', 'Despatch Clerk');
      if (wa2) waList.push(wa2);
    }
  }

  return {
    action: updated,
    attachedSummary: attachedInfo,
    replyDocNos: replyNos,
    whatsapp: waList,
    message: 'ATR saved and sent for review.' + (revMail.sent ? '' : ' (' + revMail.reason + ')')
  };
}

function reviewLetterAction_(ctx, payload) {
  const actionId = normalizeText_(payload.actionId);
  const decision = normalizeText_(payload.decision); // 'Close' or 'Return'
  if (decision !== 'Close' && decision !== 'Return') throw new Error('Decision must be Close or Return.');
  const comment = normalizeText_(payload.comment).slice(0, 1500);
  if (decision === 'Return' && !comment) throw new Error('A comment is required when returning a letter.');

  const row = readRecords_('LetterActions').find(function (a) { return a.ActionId === actionId; });
  if (!row) throw new Error('Letter action not found.');
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (normalizeEmail_(row.AssignedByEmail) !== normalizeEmail_(ctx.email) && appRole !== 'Administrator') {
    throw new Error('Only the assigning officer or an Administrator can review this letter.');
  }

  const stamp = nowIso_();
  const nextState = decision === 'Close' ? 'Closed' : 'Returned';
  const issueBy = decision === 'Close' ? computeIssueByDate_(row.Priority, stamp) : '';

  const updated = withLock_(function () {
    const u = updateRecordByKey_('LetterActions', 'ActionId', actionId, {
      State: nextState,
      ClosedAt: decision === 'Close' ? stamp : '',
      UpdatedAt: stamp
    });
    appendLetterHistory_(actionId, row.DocId, decision === 'Close' ? 'Closed' : 'Returned', ctx.email, ctx.person.FullName, comment || decision, {
      verbalOrders: payload.verbalOrders
    });

    if (decision === 'Close' && !toBool_(row.NoLetterToAttach)) {
      const existingDsp = readRecords_('DespatchRegister').find(function (d) { return d.ActionId === actionId; });
      if (existingDsp) {
        updateRecordByKey_('DespatchRegister', 'DespatchId', existingDsp.DespatchId, {
          ApprovedBy: ctx.person.FullName,
          ApprovedAt: stamp,
          IssueByDate: issueBy,
          Status: 'Ready to issue',
          UpdatedAt: stamp
        });
      } else {
        appendRecord_('DespatchRegister', {
          DespatchId: newId_('dsp'),
          OfficeId: row.OfficeId,
          Year: currentYearStr_(),
          DespatchNo: '',
          OfficePrefix: '',
          DocId: row.DocId,
          DocNo: row.DocNo,
          ActionId: actionId,
          LetterNo: '',
          Subject: row.Subject,
          AddressedTo: '',
          Priority: row.Priority,
          ApprovedBy: ctx.person.FullName,
          ApprovedAt: stamp,
          IssueByDate: issueBy,
          IssuedOn: '',
          Mode: '',
          IssuedBy: '',
          SoftCopyFileId: '',
          SoftCopyUrl: '',
          SignedFileId: '',
          SignedUrl: '',
          Status: 'Ready to issue',
          CreatedAt: stamp,
          UpdatedAt: stamp
        });
      }
    }
    logAudit_(ctx.email, ctx.officeId, 'LETTER_' + decision.toUpperCase(), 'LetterActions', actionId, comment || nextState);
    return u;
  });

  const coord = findPersonByEmailOrId_(row.CoordinatorEmail);
  const msg = decision === 'Close'
    ? 'DakMitra: Letter closed/approved\n' + row.Subject + (issueBy ? '\nIssue by: ' + formatDateDisplay_(issueBy) : '')
    : 'DakMitra: Letter RETURNED for correction\n' + row.Subject + '\nComment: ' + comment;
  const mail = sendSafeLetterEmail_(row.CoordinatorEmail, '[DakMitra] ' + (decision === 'Close' ? 'Approved: ' : 'Returned: ') + row.Subject, msg);
  const wa = buildWaPrompt_(coord, msg, 'Coordinator');
  return {
    action: updated,
    issueByDate: issueBy,
    whatsapp: wa ? [wa] : [],
    message: (decision === 'Close' ? 'Letter closed and added to Despatch (Ready to issue).' : 'Letter returned with your comment.') + (mail.sent ? '' : ' (' + mail.reason + ')')
  };
}

function createNewLetterForReview_(ctx, payload) {
  const subject = normalizeText_(payload.subject).slice(0, 500);
  if (!subject) throw new Error('Subject is required.');
  const reviewer = findPersonByEmailOrId_(payload.reviewerEmail || payload.reviewerId);
  if (!reviewer) throw new Error('Choose a Publisher or Administrator as reviewer.');
  const priority = assertInList_(payload.priority || 'Ordinary', ENUMS.PRIORITIES, 'priority');
  const attachedInfo = resolveDocNumbersForUser_(ctx, payload.attachedDocNos || '');
  const attachedNosStr = attachedInfo.found.map(function (d) { return '#' + d.docNo; }).join(', ');

  let docNo = '';
  let docId = '';
  if (payload.file && payload.file.base64) {
    const folder = resolveDriveFolderForDoc_('Private', 'Draft', '');
    const saved = saveValidatedDocFile_(folder, payload.file.name, payload.file.mimeType, payload.file.base64, payload.file.name);
    const createdDoc = withLock_(function () {
      const no = nextWholeDocNo_();
      const stamp = nowIso_();
      return appendRecord_('Documents', {
        DocId: newId_('doc'),
        DocNo: no,
        ParentDocId: '',
        RecordKind: 'Document',
        OfficeId: ctx.officeId,
        Subject: subject,
        FileName: saved.fileName,
        Category: normalizeText_(payload.category) || 'Government Letters',
        RefNo: '',
        IssueDate: todayDateIso_(),
        AddressedTo: normalizeText_(payload.addressee),
        Sender: ctx.person.FullName,
        InterventionId: '',
        CoordinatorEmail: ctx.email,
        CoordinatorName: ctx.person.FullName,
        Description: normalizeText_(payload.note).slice(0, 1500),
        Visibility: 'Private',
        PubState: 'Draft',
        VisibleFrom: '',
        VisibleUntil: '',
        AllowedGroups: 'Staff',
        AlternateUrl: '',
        DriveFileId: saved.fileId,
        FileUrl: saved.fileUrl,
        MimeType: normalizeText_(payload.file.mimeType).toLowerCase(),
        FileSize: String(saved.fileSize),
        NeedsReview: 'FALSE',
        UploadedByName: ctx.person.FullName,
        UploadedByEmail: ctx.email,
        UploadedAt: stamp,
        IsDeleted: 'FALSE',
        UpdatedAt: stamp
      });
    });
    docId = createdDoc.DocId;
    docNo = createdDoc.DocNo;
  }

  const dueDate = addDaysIso_(todayDateIso_(), 3); // 3-day review date per spec
  const created = withLock_(function () {
    const stamp = nowIso_();
    if (!docNo) docNo = nextWholeDocNo_();
    const row = appendRecord_('LetterActions', {
      ActionId: newId_('act'),
      DocId: docId,
      DocNo: docNo,
      OfficeId: ctx.officeId,
      Kind: 'New letter',
      Subject: subject,
      CoordinatorId: ctx.person.PersonId,
      CoordinatorEmail: ctx.email,
      CoordinatorName: ctx.person.FullName,
      AssignedById: reviewer.PersonId,
      AssignedByEmail: normalizeEmail_(reviewer.Email),
      AssignedByName: reviewer.FullName,
      DiaryNo: '',
      ReceivedOn: todayDateIso_(),
      ReceivedBy: 'Internal',
      IsDO: 'FALSE',
      Priority: priority,
      DueDate: dueDate,
      AssignNote: normalizeText_(payload.note).slice(0, 1500),
      State: 'Action taken',
      ReceiptWarning: '',
      ReceiptWarningNote: '',
      AtrSummary: normalizeText_(payload.note) || 'New letter submitted for review',
      VerbalOrders: '',
      DelayReason: '',
      AttachedDocNos: attachedNosStr,
      ReplyDocIds: docId,
      NoLetterToAttach: 'FALSE',
      EmailPending: 'FALSE',
      LastReminderAt: '',
      ClosedAt: '',
      CreatedAt: stamp,
      UpdatedAt: stamp
    });
    appendLetterHistory_(row.ActionId, docId, 'New letter sent for review', ctx.email, ctx.person.FullName, payload.note || subject, {
      attachedDocNos: attachedNosStr
    });
    return row;
  });

  const msg = 'DakMitra: New letter for review (Doc #' + docNo + ', review by ' + formatDateDisplay_(dueDate) + ')\n' + subject;
  const mail = sendSafeLetterEmail_(reviewer.Email, '[DakMitra] Review Needed: #' + docNo + ' ' + subject, msg);
  const wa = buildWaPrompt_(reviewer, msg, 'Reviewer');
  return {
    action: created,
    whatsapp: wa ? [wa] : [],
    message: 'New letter #' + docNo + ' sent to ' + reviewer.FullName + ' for review.' + (mail.sent ? '' : ' (' + mail.reason + ')')
  };
}

/* -------------------- Listing & Morning Reminders -------------------- */

function listLetterActions_(ctx) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const isPubOrAdmin = appRole === 'Publisher' || appRole === 'Administrator';
  const myEmail = normalizeEmail_(ctx.email);
  const allActions = readRecords_('LetterActions');
  const allHistory = readRecords_('LetterHistory');
  const histByAction = {};
  allHistory.forEach(function (h) {
    if (!histByAction[h.ActionId]) histByAction[h.ActionId] = [];
    histByAction[h.ActionId].push(h);
  });

  const decorated = allActions.map(function (a) {
    const overdue = isOverdue_(a.DueDate, a.State, ['Closed']);
    return Object.assign({}, a, {
      overdue: overdue,
      history: (histByAction[a.ActionId] || []).sort(function (x, y) {
        return (Number(x.StepNo) || 0) - (Number(y.StepNo) || 0);
      })
    });
  }).sort(sortLetterActions_);

  const toDo = decorated.filter(function (a) {
    return normalizeEmail_(a.CoordinatorEmail) === myEmail && (a.State === 'Assigned' || a.State === 'Returned');
  });
  const toReview = decorated.filter(function (a) {
    return (normalizeEmail_(a.AssignedByEmail) === myEmail || isPubOrAdmin) &&
      (a.State === 'Action taken' || a.State === 'Not my subject');
  });
  const assignedByMe = decorated.filter(function (a) {
    return normalizeEmail_(a.AssignedByEmail) === myEmail && a.State !== 'Closed';
  });
  const done = decorated.filter(function (a) {
    return a.State === 'Closed' && (isPubOrAdmin || normalizeEmail_(a.CoordinatorEmail) === myEmail || normalizeEmail_(a.AssignedByEmail) === myEmail);
  });
  const toIssue = readRecords_('DespatchRegister').filter(function (d) {
    return d.Status === 'Ready to issue' || d.Status === 'Pending approval';
  });
  const overdue = isPubOrAdmin ? decorated.filter(function (a) { return a.overdue; }) : [];

  const pendingMap = {};
  if (isPubOrAdmin) {
    decorated.filter(function (a) { return a.State !== 'Closed'; }).forEach(function (a) {
      const k = normalizeEmail_(a.CoordinatorEmail) || 'unassigned';
      if (!pendingMap[k]) pendingMap[k] = { name: a.CoordinatorName || k, email: k, toAct: 0, overdue: 0, waitingReview: 0 };
      if (a.State === 'Assigned' || a.State === 'Returned') pendingMap[k].toAct++;
      if (a.overdue) pendingMap[k].overdue++;
      if (a.State === 'Action taken') pendingMap[k].waitingReview++;
    });
  }

  return {
    toDo: toDo,
    toReview: toReview,
    assignedByMe: assignedByMe,
    done: done,
    toIssue: toIssue,
    all: isPubOrAdmin ? decorated : [],
    overdue: overdue,
    pendingByCoordinator: Object.keys(pendingMap).map(function (k) { return pendingMap[k]; }).sort(function (a, b) { return b.overdue - a.overdue; }),
    badgeCount: toDo.length + toReview.length
  };
}

/**
 * 8 AM daily reminder trigger: one combined email per coordinator with overdue letters
 * (repeated every 3 days) and letters whose first email could not be sent.
 */
function sendLetterMorningReminders() {
  const today = todayDateIso_();
  const actions = readRecords_('LetterActions').filter(function (a) { return a.State !== 'Closed'; });
  const byCoord = {};
  actions.forEach(function (a) {
    const overdue = isOverdue_(a.DueDate, a.State, ['Closed']);
    const pendingMail = toBool_(a.EmailPending);
    const lastRem = String(a.LastReminderAt || '').slice(0, 10);
    const dueForRepeat = !lastRem || addDaysIso_(lastRem, 3) <= today;
    if ((overdue && dueForRepeat) || pendingMail) {
      const em = normalizeEmail_(a.CoordinatorEmail);
      if (!em) return;
      if (!byCoord[em]) byCoord[em] = [];
      byCoord[em].push({ action: a, overdue: overdue, pendingMail: pendingMail });
    }
  });

  Object.keys(byCoord).forEach(function (em) {
    const items = byCoord[em];
    const lines = items.map(function (it, i) {
      const tag = it.overdue ? 'OVERDUE (due ' + formatDateDisplay_(it.action.DueDate) + ')' : 'Action pending';
      return (i + 1) + '. ' + it.action.Subject + ' — ' + tag;
    });
    const res = sendSafeLetterEmail_(em, '[DakMitra] Daily Letter Reminder (' + items.length + ')', 'Good morning,\n\nPlease review your pending DakMitra letters:\n\n' + lines.join('\n') + '\n\nSign in to DakMitra to report ATR.');
    if (res.sent) {
      withLock_(function () {
        items.forEach(function (it) {
          updateRecordByKey_('LetterActions', 'ActionId', it.action.ActionId, {
            EmailPending: 'FALSE',
            LastReminderAt: today
          });
        });
      });
    }
  });
}
