/**
 * DakMitra — Scheduled Automations (Reminders, Drive Inbox OCR, Nightly Backup)
 *
 * Run installAllTriggers() once from the Apps Script editor after
 * initializeWorkspace() to enable all three background jobs safely.
 */

const AUTOMATIONS = {
  REMINDER_FN: 'sendDailyRemindersDigest',
  REMINDER_HOUR: 9,            // 9 AM IST
  INBOX_FN: 'processScanInbox',
  INBOX_INTERVAL_MIN: 10,
  INBOX_KEEP_DAYS: 30,
  BACKUP_FN: 'runNightlyBackup',
  BACKUP_HOUR: 2,              // 2 AM IST
  BACKUP_CONTINUE_FN: 'continueNightlyBackup',
  MAX_EXEC_MS: 4.5 * 60 * 1000 // Stop cleanly before Apps Script's 6-minute limit
};

/* -------------------- 1. Daily Reminders Digest -------------------- */

function sendDailyRemindersDigest() {
  try {
    const offices = readRecords_('Offices').filter(function (o) { return toBool_(o.Active); });
    const outward = readRecords_('OutwardRegister');
    const recipients = readRecords_('DispatchRecipients');
    const verbal = readRecords_('VerbalDirections');
    const inward = readRecords_('InwardRegister');
    const memberships = readRecords_('Memberships').filter(function (m) { return toBool_(m.Active); });

    const outById = {};
    outward.forEach(function (o) { outById[o.DispatchId] = o; });

    let sentCount = 0;
    offices.forEach(function (office) {
      const oid = office.OfficeId;
      const overdueOut = recipients.filter(function (r) {
        const p = outById[r.DispatchId];
        return p && p.OfficeId === oid && isOverdue_(p.ReplyDueDate, r.Status, ['Accepted']);
      });
      const openVerbal = verbal.filter(function (v) {
        return v.OfficeId === oid && v.Status === 'Open';
      });
      const unverifiedOcr = inward.filter(function (i) {
        return i.OfficeId === oid && !i.OcrReviewedBy;
      });
      if (!overdueOut.length && !openVerbal.length && !unverifiedOcr.length) return;

      const emails = Array.from(new Set(
        memberships
          .filter(function (m) { return m.OfficeId === oid && ['Admin', 'Officer', 'Coordinator', 'Clerk'].indexOf(m.Role) !== -1; })
          .map(function (m) { return normalizeEmail_(m.Email); })
          .filter(isValidEmail_)
      ));
      if (!emails.length) return;

      const lines = [
        'DakMitra Daily Action Digest — ' + (office.ShortName || office.OfficeName),
        'Date: ' + formatDateDisplay_(todayDateIso_()),
        ''
      ];
      if (overdueOut.length) {
        lines.push('OVERDUE OUTWARD REPLIES (' + overdueOut.length + '):');
        overdueOut.slice(0, 15).forEach(function (r) {
          const p = outById[r.DispatchId];
          lines.push('  - ' + r.RecipientName + ' | ' + p.DispatchNo + ' | ' + p.Subject + ' (Due ' + formatDateDisplay_(p.ReplyDueDate) + ', ' + r.Status + ')');
        });
        lines.push('');
      }
      if (openVerbal.length) {
        lines.push('OPEN VERBAL DIRECTIONS (' + openVerbal.length + '):');
        openVerbal.slice(0, 15).forEach(function (v) {
          const flag = isOverdue_(v.DueDate, v.Status, ['Done', 'Converted']) ? ' [OVERDUE]' : '';
          lines.push('  - ' + v.WhoName + ': ' + v.What + ' (Due ' + formatDateDisplay_(v.DueDate) + ')' + flag);
        });
        lines.push('');
      }
      if (unverifiedOcr.length) {
        lines.push('INWARD SCANS AWAITING HUMAN CHECK (' + unverifiedOcr.length + '):');
        unverifiedOcr.slice(0, 10).forEach(function (i) {
          lines.push('  - Diary ' + i.DiaryNo + ': ' + i.Subject);
        });
        lines.push('');
      }
      lines.push('Open DakMitra to update statuses.');

      MailApp.sendEmail({
        to: emails.join(','),
        subject: 'DakMitra Digest · ' + (office.ShortName || office.OfficeName) + ' (' + overdueOut.length + ' overdue, ' + openVerbal.length + ' verbal)',
        body: lines.join('\n')
      });
      sentCount++;
    });
    logAudit_('system', '', 'REMINDER_DIGEST', 'System', '', 'Sent ' + sentCount + ' office digest email(s)');
    return { sentCount: sentCount };
  } catch (e) {
    console.error('sendDailyRemindersDigest failed: ' + cleanError_(e));
    return { sentCount: 0, error: cleanError_(e) };
  }
}

/* -------------------- 2. Drive Scan Inbox Auto-Ingestion -------------------- */

function processScanInbox() {
  const started = Date.now();
  const inboxId = getProp_('INBOX_FOLDER_ID');
  if (!inboxId) return { skipped: true, reason: 'INBOX_FOLDER_ID not set.' };

  return withLock_(function () {
    const inboxFolder = DriveApp.getFolderById(inboxId);
    const processedFolder = getOrCreateFolder_(inboxFolder, 'Processed');
    const files = inboxFolder.getFiles();
    const defaultOfficeId = getProp_('DEFAULT_OFFICE_ID', 'off-dpo-chamba');
    const year = currentYearStr_();
    let imported = 0;

    while (files.hasNext() && (Date.now() - started) < AUTOMATIONS.MAX_EXEC_MS) {
      const file = files.next();
      const mime = String(file.getMimeType() || '').toLowerCase();
      if (APP_CONFIG.ALLOWED_MIMES.indexOf(mime) === -1) continue;
      if (file.getSize() > APP_CONFIG.MAX_UPLOAD_BYTES) continue;

      let suggestion = { subject: file.getName(), senderOffice: '', letterNo: '', letterDate: '', priorityHint: 'Ordinary', extractedText: '' };
      let ocrSource = 'inbox-no-ai';
      if (getProp_('GEMINI_API_KEY') && ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].indexOf(mime) !== -1) {
        try {
          const b64 = Utilities.base64Encode(file.getBlob().getBytes());
          const ocr = ocrInwardScan_({ officeId: defaultOfficeId }, { mimeType: mime, base64: b64 });
          suggestion = Object.assign(suggestion, ocr.suggestion || {});
          ocrSource = ocr.model || 'gemini';
        } catch (err) {
          console.error('Inbox OCR skipped for ' + file.getName() + ': ' + cleanError_(err));
        }
      }

      const tempDiaryNo = 'PENDING-' + file.getId().slice(0, 6).toUpperCase();
      appendRecord_('InwardRegister', {
        EntryId: newId_('inw'),
        OfficeId: defaultOfficeId,
        Year: year,
        DiaryNo: tempDiaryNo,
        ReceivedDate: todayDateIso_(),
        Mode: 'WhatsApp/Digital',
        SenderName: '',
        SenderOffice: suggestion.senderOffice || '',
        LetterNo: suggestion.letterNo || '',
        LetterDate: suggestion.letterDate || '',
        Subject: suggestion.subject || file.getName(),
        InterventionId: '',
        Priority: ENUMS.PRIORITIES.indexOf(suggestion.priorityHint) !== -1 ? suggestion.priorityHint : 'Ordinary',
        DueDate: addDaysIso_(todayDateIso_(), 3),
        AssignedToEmail: '',
        Status: 'Needs Review',
        Visibility: 'Internal',
        DriveFileId: file.getId(),
        FileName: file.getName(),
        FileUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(file.getId()) + '/view',
        ExtractedText: String(suggestion.extractedText || '').slice(0, 30000),
        OcrSource: ocrSource,
        OcrReviewedBy: '',   // Human MUST review & assign manual Diary No.
        OcrReviewedAt: '',
        Remarks: 'Auto-imported from Drive Scan Inbox. Assign manual Diary No. and verify details.',
        CreatedBy: 'scan-inbox',
        CreatedAt: nowIso_(),
        UpdatedAt: nowIso_()
      });

      file.moveTo(processedFolder);
      imported++;
    }

    // Clean originals older than INBOX_KEEP_DAYS (keeps record + linked copy safe)
    const cutoff = Date.now() - AUTOMATIONS.INBOX_KEEP_DAYS * 86400000;
    const oldFiles = processedFolder.getFiles();
    while (oldFiles.hasNext() && (Date.now() - started) < AUTOMATIONS.MAX_EXEC_MS) {
      const old = oldFiles.next();
      if (old.getLastUpdated().getTime() < cutoff) {
        old.setDescription('Retained past inbox cleanup window — verify copy before deleting.');
      }
    }

    if (imported) logAudit_('scan-inbox', defaultOfficeId, 'INBOX_IMPORT', 'InwardRegister', '', 'Imported ' + imported + ' scan(s)');
    return { imported: imported };
  }, 15000, { skipped: true, reason: 'Lock busy' });
}

/* -------------------- 3. Nightly Incremental Backup -------------------- */

function runNightlyBackup() {
  const started = Date.now();
  const dbId = getProp_('DATABASE_ID');
  const backupRootId = getProp_('BACKUPS_FOLDER_ID');
  if (!dbId || !backupRootId) return { skipped: true, reason: 'Backup properties not initialized.' };

  const backupRoot = DriveApp.getFolderById(backupRootId);
  const stamp = todayDateIso_();
  const dayFolder = getOrCreateFolder_(backupRoot, 'Snapshot-' + stamp);

  // Copy master spreadsheet cleanly
  const dbFile = DriveApp.getFileById(dbId);
  const copyName = 'DakMitra_DB_' + stamp;
  const existing = dayFolder.getFilesByName(copyName);
  if (!existing.hasNext()) {
    dbFile.makeCopy(copyName, dayFolder);
  }

  // Queue incremental Drive attachment backups using AppMeta cursor
  setProp_('BACKUP_LAST_RUN', nowIso_());
  setProp_('BACKUP_PENDING_DAY', stamp);
  const done = continueNightlyBackup(started);
  try { pruneOldBackups_(7); } catch (e) { /* non-fatal */ }
  logAudit_('system', '', 'NIGHTLY_BACKUP', 'System', '', 'Snapshot ' + stamp + ' status: ' + JSON.stringify(done));
  return done;
}

function continueNightlyBackup(startedAt) {
  // When invoked by a time-based trigger, Google passes an event object instead of a timestamp.
  const started = typeof startedAt === 'number' && isFinite(startedAt) ? startedAt : Date.now();
  const backupRootId = getProp_('BACKUPS_FOLDER_ID');
  const rootId = getProp_('ROOT_FOLDER_ID');
  const stamp = getProp_('BACKUP_PENDING_DAY', todayDateIso_());
  if (!backupRootId || !rootId) return { copied: 0, remaining: false };

  const lastOkIso = getProp_('BACKUP_CURSOR_ISO', '1970-01-01T00:00:00.000Z');
  const lastOkMs = new Date(lastOkIso).getTime() || 0;
  const dayFolder = getOrCreateFolder_(DriveApp.getFolderById(backupRootId), 'Snapshot-' + stamp);
  const filesFolder = getOrCreateFolder_(dayFolder, 'ChangedFiles');
  const queue = parseJsonSafe_(getProp_('BACKUP_QUEUE_JSON', '[]'), []);

  if (!queue.length) {
    const dbId = getProp_('DATABASE_ID');
    const seen = [];
    const scanFolder = function (folder) {
      if (folder.getId() === backupRootId) return;
      const it = folder.getFiles();
      while (it.hasNext()) {
        const f = it.next();
        if (f.getId() === dbId) continue;
        if (f.getLastUpdated().getTime() > lastOkMs) {
          seen.push(f.getId());
        }
      }
      const subs = folder.getFolders();
      while (subs.hasNext()) scanFolder(subs.next());
    };
    scanFolder(DriveApp.getFolderById(rootId));
    queue.push.apply(queue, seen);
  }

  let copied = 0;
  while (queue.length && (Date.now() - started) < AUTOMATIONS.MAX_EXEC_MS) {
    const fid = queue.shift();
    try {
      const f = DriveApp.getFileById(fid);
      if (!filesFolder.getFilesByName(f.getName()).hasNext()) {
        f.makeCopy(f.getName(), filesFolder);
        copied++;
      }
    } catch (e) { /* file removed/inaccessible */ }
  }

  if (queue.length) {
    // Keep persisted queue safely under Apps Script's ~9 KB per-property limit.
    const trimmed = queue.slice(0, 180);
    setProp_('BACKUP_QUEUE_JSON', JSON.stringify(trimmed));
    clearHandlerTriggers_(AUTOMATIONS.BACKUP_CONTINUE_FN);
    ScriptApp.newTrigger(AUTOMATIONS.BACKUP_CONTINUE_FN).timeBased().after(60 * 1000).create();
    return { copied: copied, remaining: true, left: trimmed.length, overflow: queue.length > trimmed.length };
  }

  setProp_('BACKUP_QUEUE_JSON', '[]');
  setProp_('BACKUP_CURSOR_ISO', nowIso_());
  clearHandlerTriggers_(AUTOMATIONS.BACKUP_CONTINUE_FN);
  return { copied: copied, remaining: false };
}

/* -------------------- Trigger Management -------------------- */

function clearHandlerTriggers_(handlerName) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === handlerName) ScriptApp.deleteTrigger(t);
  });
}

function installAllTriggers() {
  clearHandlerTriggers_(APP_CONFIG.WARMUP.HANDLER);
  clearHandlerTriggers_(AUTOMATIONS.REMINDER_FN);
  clearHandlerTriggers_(AUTOMATIONS.INBOX_FN);
  clearHandlerTriggers_(AUTOMATIONS.BACKUP_FN);
  clearHandlerTriggers_('runPeriodicAccessSync');
  clearHandlerTriggers_('sendLetterMorningReminders');

  ScriptApp.newTrigger(APP_CONFIG.WARMUP.HANDLER).timeBased().everyMinutes(APP_CONFIG.WARMUP.INTERVAL_MINUTES).create();
  ScriptApp.newTrigger(AUTOMATIONS.REMINDER_FN).timeBased().everyDays(1).atHour(AUTOMATIONS.REMINDER_HOUR).create();
  ScriptApp.newTrigger('sendLetterMorningReminders').timeBased().everyDays(1).atHour(AUTOMATIONS.REMINDER_HOUR).create();
  ScriptApp.newTrigger(AUTOMATIONS.INBOX_FN).timeBased().everyMinutes(AUTOMATIONS.INBOX_INTERVAL_MIN).create();
  ScriptApp.newTrigger('runPeriodicAccessSync').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger(AUTOMATIONS.BACKUP_FN).timeBased().everyDays(1).atHour(AUTOMATIONS.BACKUP_HOUR).create();
  warmPublicCache();
  return { installed: true };
}

function removeAllTriggers() {
  [APP_CONFIG.WARMUP.HANDLER, AUTOMATIONS.REMINDER_FN, 'sendLetterMorningReminders', AUTOMATIONS.INBOX_FN, 'runPeriodicAccessSync', AUTOMATIONS.BACKUP_FN, AUTOMATIONS.BACKUP_CONTINUE_FN]
    .forEach(clearHandlerTriggers_);
  return { removed: true };
}

function getSystemStatus_() {
  const activeTriggers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  return {
    databaseConfigured: !!getProp_('DATABASE_ID'),
    geminiConfigured: !!getProp_('GEMINI_API_KEY'),
    backupLastRun: getProp_('BACKUP_LAST_RUN', ''),
    activeTriggers: activeTriggers,
    officeCount: readRecords_('Offices').length,
    inwardCount: readRecords_('InwardRegister').length,
    outwardCount: readRecords_('OutwardRegister').length
  };
}
