/**
 * DakMitra — Documents Module (Phase 2)
 * Permanent numbering (1, 2, 3... / 4.1 / 12-A), server magic-bytes validation,
 * Public/Private Drive folder split, IST visibility windows, group access control,
 * Category requests, cascade delete (number never reused), and likes.
 */

/* -------------------- Permanent Document Numbering -------------------- */

function excelColLabel_(n) {
  let num = Number(n) || 1;
  let out = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

function nextWholeDocNo_() {
  return withLock_(function () {
    const rows = readRecords_('AppMeta');
    const rec = rows.find(function (r) { return r.Key === 'NEXT_DOC_NO'; });
    let next = rec ? (parseInt(rec.Value, 10) || 1) : 1;
    // Also ensure counter is strictly higher than any existing whole DocNo
    readRecords_('Documents').forEach(function (d) {
      const m = String(d.DocNo || '').match(/^(\d+)$/);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val >= next) next = val + 1;
      }
    });
    const assigned = String(next);
    const stamp = nowIso_();
    if (rec) {
      updateRecordByKey_('AppMeta', 'Key', 'NEXT_DOC_NO', { Value: String(next + 1), UpdatedAt: stamp });
    } else {
      appendRecord_('AppMeta', { Key: 'NEXT_DOC_NO', Value: String(next + 1), UpdatedAt: stamp });
    }
    return assigned;
  });
}

function nextReplyDocNo_(parentDocNo) {
  const base = normalizeText_(parentDocNo);
  const re = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.(\\d+)$');
  let maxSub = 0;
  readRecords_('Documents').forEach(function (d) {
    const m = String(d.DocNo || '').match(re);
    if (m) {
      const sub = parseInt(m[1], 10);
      if (sub > maxSub) maxSub = sub;
    }
  });
  return base + '.' + String(maxSub + 1);
}

function nextEnclosureDocNo_(parentDocNo) {
  const base = normalizeText_(parentDocNo);
  const re = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-([A-Z]+)$');
  let maxIdx = 0;
  readRecords_('Documents').forEach(function (d) {
    const m = String(d.DocNo || '').match(re);
    if (m) {
      let val = 0;
      const letters = m[1];
      for (let i = 0; i < letters.length; i++) {
        val = val * 26 + (letters.charCodeAt(i) - 64);
      }
      if (val > maxIdx) maxIdx = val;
    }
  });
  return base + '-' + excelColLabel_(maxIdx + 1);
}

/* -------------------- File Validation & Magic Bytes -------------------- */

function fileExt_(fileName) {
  const s = normalizeText_(fileName).toLowerCase();
  const idx = s.lastIndexOf('.');
  return idx >= 0 ? s.slice(idx + 1) : '';
}

function sanitizeDocFileName_(rawName, origName) {
  const ext = fileExt_(origName) || fileExt_(rawName);
  let base = normalizeText_(rawName || origName)
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (ext && base.toLowerCase().endsWith('.' + ext)) {
    base = base.slice(0, -(ext.length + 1));
  }
  const maxBase = Math.max(12, 80 - (ext ? ext.length + 1 : 0));
  base = base.slice(0, maxBase).trim() || ('document_' + Date.now());
  return ext ? (base + '.' + ext) : base;
}

function unsignedByte_(b) {
  return b < 0 ? b + 256 : b;
}

function verifyFileMagicBytes_(bytes, ext, mimeType) {
  const cleanMime = normalizeText_(mimeType).toLowerCase();
  if (/^video\//i.test(cleanMime)) {
    throw new Error('Video files are not allowed.');
  }
  const cleanExt = normalizeText_(ext).toLowerCase();
  if (APP_CONFIG.ALLOWED_EXTENSIONS.indexOf(cleanExt) === -1) {
    throw new Error('Unsupported file extension: .' + (cleanExt || '(none)'));
  }
  if (APP_CONFIG.ALLOWED_MIMES.indexOf(cleanMime) === -1) {
    throw new Error('Unsupported file type: ' + (cleanMime || '(unknown)'));
  }
  if (!bytes || !bytes.length) {
    throw new Error('Uploaded file appears empty.');
  }
  if (bytes.length > APP_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 10 MB limit.');
  }

  const b = function (i) { return i < bytes.length ? unsignedByte_(bytes[i]) : -1; };
  const ascii = function (start, len) {
    let s = '';
    for (let i = start; i < start + len && i < bytes.length; i++) s += String.fromCharCode(unsignedByte_(bytes[i]));
    return s;
  };

  if (cleanExt === 'pdf') {
    if (ascii(0, 5) !== '%PDF-') throw new Error('File does not match a valid PDF header.');
  } else if (cleanExt === 'jpg' || cleanExt === 'jpeg') {
    if (!(b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF)) throw new Error('File does not match a valid JPEG image.');
  } else if (cleanExt === 'png') {
    if (!(b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47)) throw new Error('File does not match a valid PNG image.');
  } else if (cleanExt === 'gif') {
    if (ascii(0, 4) !== 'GIF8') throw new Error('File does not match a valid GIF image.');
  } else if (cleanExt === 'webp') {
    if (!(ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP')) throw new Error('File does not match a valid WebP image.');
  } else if (['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'zip'].indexOf(cleanExt) !== -1) {
    if (!(b(0) === 0x50 && b(1) === 0x4B)) throw new Error('File does not match a valid archive/Office document.');
  } else if (['doc', 'xls', 'ppt'].indexOf(cleanExt) !== -1) {
    const isOle = b(0) === 0xD0 && b(1) === 0xCF && b(2) === 0x11 && b(3) === 0xE0;
    const isZip = b(0) === 0x50 && b(1) === 0x4B;
    if (!isOle && !isZip) throw new Error('File does not match a valid Office document.');
  } else if (cleanExt === 'rtf') {
    if (ascii(0, 5) !== '{\\rtf') throw new Error('File does not match a valid RTF document.');
  } else if (cleanExt === 'wav') {
    if (!(ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE')) throw new Error('File does not match a valid WAV audio file.');
  } else if (cleanExt === 'mp3') {
    const isId3 = ascii(0, 3) === 'ID3';
    const isSync = b(0) === 0xFF && (b(1) & 0xE0) === 0xE0;
    if (!isId3 && !isSync) throw new Error('File does not match a valid MP3 audio file.');
  }
  return true;
}

/* -------------------- IST Visibility Window & Access -------------------- */

function isWithinVisibilityWindow_(doc, nowIstDate) {
  const today = nowIstDate || todayDateIso_();
  const from = normalizeText_(doc.VisibleFrom).slice(0, 10);
  const until = normalizeText_(doc.VisibleUntil).slice(0, 10);
  if (from && today < from) return false;
  if (until && today > until) return false;
  return true;
}

function getAllowedGroupsArray_(raw) {
  return String(raw || '')
    .split(',')
    .map(function (s) { return normalizeText_(s); })
    .filter(Boolean);
}

function buildDocDescription_(doc) {
  const lines = [
    'Doc No.: ' + (doc.DocNo || ''),
    'Subject: ' + (doc.Subject || ''),
    'Category: ' + (doc.Category || ''),
    'Intervention: ' + (doc.InterventionName || doc.InterventionId || ''),
    'Coordinator: ' + (doc.CoordinatorName || ''),
    'Ref No.: ' + (doc.RefNo || ''),
    'Issue Date: ' + (doc.IssueDate || ''),
    'Sender: ' + (doc.Sender || ''),
    'Addressed To: ' + (doc.AddressedTo || '')
  ];
  return lines.join('\n').slice(0, 1000);
}

function resolveDriveFolderForDoc_(visibility, pubState, interventionName) {
  const isPublic = visibility === 'Public' && pubState === 'Published';
  const rootProp = isPublic ? 'PUBLIC_FOLDER_ID' : 'PRIVATE_FOLDER_ID';
  const rootId = getProp_(rootProp) || getProp_('ROOT_FOLDER_ID');
  if (!rootId) throw new Error('Drive folders not initialized. Run initializeWorkspace() first.');
  const parent = DriveApp.getFolderById(rootId);
  const subName = normalizeText_(interventionName).slice(0, 90) || 'General (no intervention)';
  return getOrCreateFolder_(parent, subName);
}

function applyDrivePermissions_(file, doc, allowedEmails) {
  // Always strip public access first before applying narrower permissions
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) { /* continue */ }
  try {
    file.getViewers().forEach(function (u) {
      try { file.removeViewer(u); } catch (err) { /* ignore */ }
    });
  } catch (e) { /* continue */ }

  const failedEmails = [];
  const isPublicPublished = doc.Visibility === 'Public' && doc.PubState === 'Published';
  const isPrivatePublished = doc.Visibility === 'Private' && doc.PubState === 'Published';

  if (isPublicPublished) {
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) { /* logged by caller if needed */ }
  } else if (isPrivatePublished) {
    try {
      file.setShareableByEditors(false);
    } catch (e) { /* optional */ }
    // Add individual viewers quietly when available
    (allowedEmails || []).forEach(function (email) {
      const clean = normalizeEmail_(email);
      if (!isValidEmail_(clean)) return;
      try {
        file.addViewer(clean);
      } catch (e) {
        failedEmails.push(clean);
      }
    });
  }

  try {
    file.setDescription(buildDocDescription_(doc));
  } catch (e) { /* optional */ }

  return failedEmails;
}

function saveValidatedDocFile_(folder, fileName, mimeType, base64Data, origName) {
  const safeName = sanitizeDocFileName_(fileName, origName || fileName);
  const ext = fileExt_(safeName);
  const b64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(b64);
  verifyFileMagicBytes_(bytes, ext, mimeType);
  const blob = Utilities.newBlob(bytes, normalizeText_(mimeType).toLowerCase(), safeName);
  const file = folder.createFile(blob);
  return {
    file: file,
    fileId: file.getId(),
    fileName: file.getName(),
    fileUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(file.getId()) + '/view',
    fileSize: bytes.length
  };
}

function describeAudience_(doc) {
  if (doc.PubState === 'Draft') return 'Only Uploaders, Publishers, and Administrators can see it (Draft).';
  if (doc.Visibility === 'Public') return 'Anyone can see it on the public website.';
  const groups = getAllowedGroupsArray_(doc.AllowedGroups);
  if (!groups.length) return 'Only Staff group members can open it (Private).';
  return 'Only ' + groups.join(', ') + ' can open it (Private).';
}

/* -------------------- Document Listing & Server RBAC -------------------- */

function canUserViewDocument_(ctx, doc) {
  if (toBool_(doc.IsDeleted)) return false;
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (appRole === 'Uploader' || appRole === 'Publisher' || appRole === 'Administrator') {
    return true;
  }
  if (doc.PubState !== 'Published') return false;
  if (!isWithinVisibilityWindow_(doc)) return false;
  if (doc.Visibility === 'Public') return true;
  const groups = getAllowedGroupsArray_(doc.AllowedGroups);
  if (groups.indexOf('Concerned Coordinator') !== -1 &&
      normalizeEmail_(doc.CoordinatorEmail) === normalizeEmail_(ctx.email)) {
    return true;
  }
  // Group members without a role match their office type / Staff group
  const officeType = ctx.activeOffice ? ctx.activeOffice.officeType : '';
  if (!groups.length || groups.indexOf('Staff') !== -1) return true;
  if (officeType === 'BPO' && groups.indexOf('BPOs') !== -1) return true;
  if (officeType === 'BEEO' && groups.indexOf('BEEOs') !== -1) return true;
  return false;
}

function listDocuments_(ctx, payload) {
  const filters = payload || {};
  const all = readRecords_('Documents').filter(function (d) { return !toBool_(d.IsDeleted); });
  const likesByDoc = {};
  readRecords_('Likes').forEach(function (l) {
    likesByDoc[l.DocId] = (likesByDoc[l.DocId] || 0) + 1;
  });

  const intsById = {};
  readRecords_('Interventions').forEach(function (i) { intsById[i.InterventionId] = i.Name; });

  const childrenByParent = {};
  all.forEach(function (d) {
    if (d.ParentDocId && canUserViewDocument_(ctx, d)) {
      if (!childrenByParent[d.ParentDocId]) childrenByParent[d.ParentDocId] = [];
      childrenByParent[d.ParentDocId].push(d);
    }
  });

  const items = all
    .filter(function (d) { return (d.RecordKind || 'Document') === 'Document' && canUserViewDocument_(ctx, d); })
    .filter(function (d) {
      if (filters.needsReview && !toBool_(d.NeedsReview)) return false;
      if (filters.category && d.Category !== filters.category) return false;
      if (filters.interventionId && d.InterventionId !== filters.interventionId) return false;
      return true;
    })
    .map(function (d) {
      return Object.assign({}, d, {
        interventionName: intsById[d.InterventionId] || '',
        likesCount: likesByDoc[d.DocId] || 0,
        children: (childrenByParent[d.DocId] || []).sort(function (a, b) {
          return String(a.DocNo).localeCompare(String(b.DocNo), undefined, { numeric: true });
        })
      });
    })
    .sort(function (a, b) {
      return String(b.UploadedAt || '').localeCompare(String(a.UploadedAt || ''));
    });

  return { documents: items, total: items.length };
}

/* -------------------- Upload Document -------------------- */

function uploadDocument_(ctx, payload) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  if (['Uploader', 'Publisher', 'Administrator'].indexOf(appRole) === -1) {
    throw new Error('Only Uploaders, Publishers, or Administrators can upload documents.');
  }

  const subject = normalizeText_(payload.subject).slice(0, 500);
  if (!subject) throw new Error('Subject is required.');
  const categoryRaw = normalizeText_(payload.category);
  const otherCategory = normalizeText_(payload.otherCategory);
  if (!categoryRaw && !otherCategory) throw new Error('Category is required.');
  const category = otherCategory ? 'Miscellaneous' : categoryRaw;

  const altUrl = normalizeText_(payload.alternateUrl);
  const safeAlt = altUrl ? safeHttpsUrl_(altUrl) : '';
  if (altUrl && !safeAlt) throw new Error('Alternate link must start with https://');

  if (!payload.file || !payload.file.base64) {
    throw new Error('Please choose a file to upload.');
  }

  // Server-side RBAC: Uploader is ALWAYS forced to Private + Draft
  let visibility = normalizeText_(payload.visibility) || 'Private';
  let pubState = normalizeText_(payload.pubState) || 'Draft';
  if (appRole === 'Uploader') {
    visibility = 'Private';
    pubState = 'Draft';
  } else {
    assertInList_(visibility, ['Public', 'Private'], 'visibility');
    assertInList_(pubState, ['Draft', 'Published'], 'publication state');
  }

  const intId = normalizeText_(payload.interventionId);
  const intRow = intId ? readRecords_('Interventions').find(function (i) { return i.InterventionId === intId; }) : null;
  const intName = intRow ? intRow.Name : '';
  const coordEmail = normalizeEmail_(payload.coordinatorEmail || (intRow ? intRow.CoordinatorEmail : ''));
  const coordName = normalizeText_(payload.coordinatorName || (intRow ? intRow.CoordinatorName : ''));

  const allowedGroupsArr = Array.isArray(payload.allowedGroups)
    ? payload.allowedGroups.filter(function (g) {
        return ENUMS.GROUPS.indexOf(g) !== -1 || g === 'Concerned Coordinator';
      })
    : [];

  // Save file OUTSIDE the short script lock, with orphan cleanup on Sheet error
  const folder = resolveDriveFolderForDoc_(visibility, pubState, intName);
  const savedFile = saveValidatedDocFile_(
    folder,
    payload.fileName || payload.file.name,
    payload.file.mimeType,
    payload.file.base64,
    payload.file.name
  );

  let createdDoc;
  let failedShares = [];
  const createdEnclosures = [];

  try {
    createdDoc = withLock_(function () {
      const docNo = nextWholeDocNo_();
      const stamp = nowIso_();
      const docRecord = {
        DocId: newId_('doc'),
        DocNo: docNo,
        ParentDocId: '',
        RecordKind: 'Document',
        OfficeId: ctx.officeId,
        Subject: subject,
        FileName: savedFile.fileName,
        Category: category,
        RefNo: normalizeText_(payload.refNo).slice(0, 100),
        IssueDate: normalizeText_(payload.issueDate),
        AddressedTo: normalizeText_(payload.addressedTo).slice(0, 300),
        Sender: normalizeText_(payload.sender).slice(0, 300),
        InterventionId: intId,
        CoordinatorEmail: coordEmail,
        CoordinatorName: coordName,
        Description: normalizeText_(payload.description).slice(0, 1500),
        Visibility: visibility,
        PubState: pubState,
        VisibleFrom: normalizeText_(payload.visibleFrom),
        VisibleUntil: normalizeText_(payload.visibleUntil),
        AllowedGroups: allowedGroupsArr.join(','),
        AlternateUrl: safeAlt,
        DriveFileId: savedFile.fileId,
        FileUrl: savedFile.fileUrl,
        MimeType: normalizeText_(payload.file.mimeType).toLowerCase(),
        FileSize: String(savedFile.fileSize),
        NeedsReview: toBool_(payload.needsReview) ? 'TRUE' : 'FALSE',
        UploadedByName: ctx.person.FullName,
        UploadedByEmail: ctx.email,
        UploadedAt: stamp,
        IsDeleted: 'FALSE',
        UpdatedAt: stamp
      };
      appendRecord_('Documents', docRecord);

      if (otherCategory) {
        appendRecord_('CategoryRequests', {
          RequestId: newId_('creq'),
          DocId: docRecord.DocId,
          RequestedName: otherCategory.slice(0, 80),
          RequestedByEmail: ctx.email,
          Status: 'Pending',
          ResolvedName: '',
          ResolvedBy: '',
          ResolvedAt: '',
          CreatedAt: stamp
        });
      }

      logAudit_(ctx.email, ctx.officeId, 'DOC_UPLOAD', 'Documents', docRecord.DocId, 'Doc #' + docNo + ' · ' + visibility + '/' + pubState);
      return docRecord;
    });
  } catch (sheetErr) {
    // Orphan cleanup if Sheet write fails
    try { savedFile.file.setTrashed(true); } catch (e) { /* ignore */ }
    throw sheetErr;
  }

  failedShares = applyDrivePermissions_(savedFile.file, Object.assign({}, createdDoc, { InterventionName: intName }), coordEmail ? [coordEmail] : []);

  // Optional enclosures uploaded alongside the document
  const encList = Array.isArray(payload.enclosures) ? payload.enclosures.slice(0, 10) : [];
  encList.forEach(function (enc) {
    if (!enc || !enc.base64) return;
    try {
      const encSaved = saveValidatedDocFile_(folder, enc.name, enc.mimeType, enc.base64, enc.name);
      const encRow = withLock_(function () {
        const encNo = nextEnclosureDocNo_(createdDoc.DocNo);
        const stamp = nowIso_();
        const r = {
          DocId: newId_('doc'),
          DocNo: encNo,
          ParentDocId: createdDoc.DocId,
          RecordKind: 'Enclosure',
          OfficeId: ctx.officeId,
          Subject: enc.name || ('Enclosure ' + encNo),
          FileName: encSaved.fileName,
          Category: category,
          RefNo: '',
          IssueDate: createdDoc.IssueDate,
          AddressedTo: '',
          Sender: '',
          InterventionId: intId,
          CoordinatorEmail: coordEmail,
          CoordinatorName: coordName,
          Description: '',
          Visibility: visibility,
          PubState: pubState,
          VisibleFrom: createdDoc.VisibleFrom,
          VisibleUntil: createdDoc.VisibleUntil,
          AllowedGroups: createdDoc.AllowedGroups,
          AlternateUrl: '',
          DriveFileId: encSaved.fileId,
          FileUrl: encSaved.fileUrl,
          MimeType: normalizeText_(enc.mimeType).toLowerCase(),
          FileSize: String(encSaved.fileSize),
          NeedsReview: 'FALSE',
          UploadedByName: ctx.person.FullName,
          UploadedByEmail: ctx.email,
          UploadedAt: stamp,
          IsDeleted: 'FALSE',
          UpdatedAt: stamp
        };
        appendRecord_('Documents', r);
        return r;
      });
      applyDrivePermissions_(encSaved.file, Object.assign({}, encRow, { InterventionName: intName }), coordEmail ? [coordEmail] : []);
      createdEnclosures.push(encRow);
    } catch (encErr) {
      failedShares.push('Enclosure ' + (enc.name || '') + ' skipped: ' + encErr.message);
    }
  });

  // Post-upload notifications (quota-safe, skip self-email)
  const notices = [];
  if (toBool_(payload.notifyCoordinator) && coordEmail) {
    if (coordEmail === normalizeEmail_(ctx.email)) {
      notices.push('Skipped emailing coordinator because you are the coordinator.');
    } else {
      try {
        MailApp.sendEmail({
          to: coordEmail,
          subject: '[DakMitra] Doc #' + createdDoc.DocNo + ': ' + subject,
          body: 'Hello ' + (coordName || 'Coordinator') + ',\n\nA new document has been uploaded under your intervention:\n' +
            'Document No.: #' + createdDoc.DocNo + '\nSubject: ' + subject + '\nCategory: ' + category + '\nRef No.: ' + (createdDoc.RefNo || '-') +
            '\n\nOpen DakMitra to review.'
        });
        notices.push('Emailed coordinator ' + coordEmail + '.');
      } catch (mailErr) {
        notices.push('Saved document, but email could not be sent (quota or mail error).');
      }
    }
  }

  if (toBool_(payload.askDiaryClerk)) {
    const clerk = findClerkEmailByKeyword_('diary', ctx.officeId);
    if (clerk && clerk !== normalizeEmail_(ctx.email)) {
      try {
        MailApp.sendEmail({
          to: clerk,
          subject: '[DakMitra] Diary number needed: Doc #' + createdDoc.DocNo,
          body: 'Please assign a Diary No. from the paper register for:\nDocument No.: #' + createdDoc.DocNo + '\nSubject: ' + subject + '\nSender: ' + (createdDoc.Sender || '-')
        });
        notices.push('Notified Diary Clerk.');
      } catch (mailErr) {
        notices.push('Saved document, but Diary Clerk email could not be sent.');
      }
    }
  }

  try { invalidatePublicCache_(); } catch (e) { /* optional */ }

  return {
    document: createdDoc,
    enclosures: createdEnclosures,
    failedShares: failedShares,
    notices: notices,
    message: 'Document #' + createdDoc.DocNo + ' uploaded. ' + describeAudience_(createdDoc) +
      (failedShares.length ? ' Note: could not share with ' + failedShares.join(', ') + '.' : '') +
      (notices.length ? ' ' + notices.join(' ') : '')
  };
}

function findClerkEmailByKeyword_(keyword, officeId) {
  const rx = keyword === 'diary' ? /diary/i : /d[ei]spatch/i;
  const intMatch = readRecords_('Interventions').find(function (i) {
    return toBool_(i.Active) && rx.test(normalizeText_(i.Name)) && (!officeId || i.OfficeId === officeId);
  });
  if (intMatch && isValidEmail_(intMatch.CoordinatorEmail)) return normalizeEmail_(intMatch.CoordinatorEmail);
  const personMatch = readRecords_('People').find(function (p) {
    return toBool_(p.Active) && rx.test(normalizeText_(p.Designation)) && isValidEmail_(p.Email);
  });
  return personMatch ? normalizeEmail_(personMatch.Email) : '';
}

/* -------------------- Add Enclosure -------------------- */

function addEnclosure_(ctx, payload) {
  const parentId = normalizeText_(payload.parentDocId);
  const parent = readRecords_('Documents').find(function (d) { return d.DocId === parentId && !toBool_(d.IsDeleted); });
  if (!parent) throw new Error('Parent document not found.');

  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const isUploader = normalizeEmail_(parent.UploadedByEmail) === normalizeEmail_(ctx.email);
  if (!isUploader && appRole !== 'Publisher' && appRole !== 'Administrator') {
    throw new Error('Only the uploader, a Publisher, or an Administrator can add an enclosure.');
  }
  if (!payload.file || !payload.file.base64) throw new Error('Choose a file for the enclosure.');

  const intRow = parent.InterventionId
    ? readRecords_('Interventions').find(function (i) { return i.InterventionId === parent.InterventionId; })
    : null;
  const folder = resolveDriveFolderForDoc_(parent.Visibility, parent.PubState, intRow ? intRow.Name : '');
  const saved = saveValidatedDocFile_(folder, payload.file.name, payload.file.mimeType, payload.file.base64, payload.file.name);

  let encRow;
  try {
    encRow = withLock_(function () {
      const encNo = nextEnclosureDocNo_(parent.DocNo);
      const stamp = nowIso_();
      const row = {
        DocId: newId_('doc'),
        DocNo: encNo,
        ParentDocId: parent.DocId,
        RecordKind: 'Enclosure',
        OfficeId: parent.OfficeId,
        Subject: normalizeText_(payload.subject || payload.file.name).slice(0, 300),
        FileName: saved.fileName,
        Category: parent.Category,
        RefNo: '',
        IssueDate: parent.IssueDate,
        AddressedTo: '',
        Sender: '',
        InterventionId: parent.InterventionId,
        CoordinatorEmail: parent.CoordinatorEmail,
        CoordinatorName: parent.CoordinatorName,
        Description: '',
        Visibility: parent.Visibility,
        PubState: parent.PubState,
        VisibleFrom: parent.VisibleFrom,
        VisibleUntil: parent.VisibleUntil,
        AllowedGroups: parent.AllowedGroups,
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
      };
      appendRecord_('Documents', row);
      logAudit_(ctx.email, ctx.officeId, 'DOC_ENCLOSURE', 'Documents', row.DocId, 'Added enclosure ' + encNo + ' to #' + parent.DocNo);
      return row;
    });
  } catch (err) {
    try { saved.file.setTrashed(true); } catch (e) { /* ignore */ }
    throw err;
  }

  applyDrivePermissions_(saved.file, Object.assign({}, encRow, { InterventionName: intRow ? intRow.Name : '' }), parent.CoordinatorEmail ? [parent.CoordinatorEmail] : []);
  try { invalidatePublicCache_(); } catch (e) { /* ignore */ }
  return { enclosure: encRow, message: 'Added enclosure ' + encRow.DocNo + ' under document #' + parent.DocNo + '.' };
}

/* -------------------- Edit / Publish / Visibility -------------------- */

function updateDocument_(ctx, payload) {
  requireRole_(ctx, ['Publisher', 'Administrator']);
  const docId = normalizeText_(payload.docId);
  const existing = readRecords_('Documents').find(function (d) { return d.DocId === docId && !toBool_(d.IsDeleted); });
  if (!existing) throw new Error('Document not found.');

  const prevVis = existing.Visibility;
  const prevState = existing.PubState;
  const nextVis = payload.visibility ? assertInList_(payload.visibility, ['Public', 'Private'], 'visibility') : existing.Visibility;
  const nextState = payload.pubState ? assertInList_(payload.pubState, ['Draft', 'Published'], 'publication state') : existing.PubState;
  const nextIntId = payload.interventionId !== undefined ? normalizeText_(payload.interventionId) : existing.InterventionId;

  const altRaw = payload.alternateUrl !== undefined ? normalizeText_(payload.alternateUrl) : existing.AlternateUrl;
  const safeAlt = altRaw ? safeHttpsUrl_(altRaw) : '';
  if (altRaw && !safeAlt) throw new Error('Alternate link must start with https://');

  const nextFileName = payload.fileName ? sanitizeDocFileName_(payload.fileName, existing.FileName) : existing.FileName;
  const patch = {
    Subject: payload.subject !== undefined ? normalizeText_(payload.subject).slice(0, 500) : existing.Subject,
    FileName: nextFileName,
    Category: payload.category !== undefined ? normalizeText_(payload.category) : existing.Category,
    RefNo: payload.refNo !== undefined ? normalizeText_(payload.refNo).slice(0, 100) : existing.RefNo,
    IssueDate: payload.issueDate !== undefined ? normalizeText_(payload.issueDate) : existing.IssueDate,
    AddressedTo: payload.addressedTo !== undefined ? normalizeText_(payload.addressedTo).slice(0, 300) : existing.AddressedTo,
    Sender: payload.sender !== undefined ? normalizeText_(payload.sender).slice(0, 300) : existing.Sender,
    InterventionId: nextIntId,
    CoordinatorEmail: payload.coordinatorEmail !== undefined ? normalizeEmail_(payload.coordinatorEmail) : existing.CoordinatorEmail,
    CoordinatorName: payload.coordinatorName !== undefined ? normalizeText_(payload.coordinatorName) : existing.CoordinatorName,
    Description: payload.description !== undefined ? normalizeText_(payload.description).slice(0, 1500) : existing.Description,
    Visibility: nextVis,
    PubState: nextState,
    VisibleFrom: payload.visibleFrom !== undefined ? normalizeText_(payload.visibleFrom) : existing.VisibleFrom,
    VisibleUntil: payload.visibleUntil !== undefined ? normalizeText_(payload.visibleUntil) : existing.VisibleUntil,
    AllowedGroups: Array.isArray(payload.allowedGroups) ? payload.allowedGroups.join(',') : existing.AllowedGroups,
    AlternateUrl: safeAlt,
    NeedsReview: payload.needsReview !== undefined ? (toBool_(payload.needsReview) ? 'TRUE' : 'FALSE') : existing.NeedsReview,
    UpdatedAt: nowIso_()
  };

  if (!patch.Subject) throw new Error('Subject cannot be empty.');

  const intRow = nextIntId ? readRecords_('Interventions').find(function (i) { return i.InterventionId === nextIntId; }) : null;
  const intName = intRow ? intRow.Name : '';

  // Update Drive file BEFORE finalizing public visibility change (revoke old access first!)
  let failedShares = [];
  if (existing.DriveFileId) {
    try {
      const file = DriveApp.getFileById(existing.DriveFileId);
      failedShares = applyDrivePermissions_(file, Object.assign({}, existing, patch, { InterventionName: intName }), patch.CoordinatorEmail ? [patch.CoordinatorEmail] : []);
      if (nextFileName !== existing.FileName) {
        file.setName(nextFileName);
      }
      if (prevVis !== nextVis || prevState !== nextState || existing.InterventionId !== nextIntId) {
        const destFolder = resolveDriveFolderForDoc_(nextVis, nextState, intName);
        file.moveTo(destFolder);
      }
    } catch (driveErr) {
      failedShares.push('Drive sync note: ' + driveErr.message);
    }
  }

  const updated = withLock_(function () {
    const u = updateRecordByKey_('Documents', 'DocId', docId, patch);
    logAudit_(ctx.email, ctx.officeId, 'DOC_UPDATE', 'Documents', docId, '#' + existing.DocNo + ' ' + prevVis + '/' + prevState + ' -> ' + nextVis + '/' + nextState);
    return u;
  });

  try { invalidatePublicCache_(); } catch (e) { /* ignore */ }

  let msg = '"' + updated.Subject + '" ';
  if (prevState !== nextState) msg += 'is now ' + nextState + ' (was ' + prevState + '). ';
  else if (prevVis !== nextVis) msg += 'is now ' + nextVis + ' (was ' + prevVis + '). ';
  else msg += 'was updated. ';
  msg += describeAudience_(updated);
  if (failedShares.length) msg += ' (' + failedShares.join(', ') + ')';

  return { document: updated, message: msg };
}

/* -------------------- Cascade Delete (Admin Only, Number Never Reused) -------------------- */

function deleteDocument_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const docId = normalizeText_(payload.docId);
  const all = readRecords_('Documents').filter(function (d) { return !toBool_(d.IsDeleted); });
  const target = all.find(function (d) { return d.DocId === docId; });
  if (!target) throw new Error('Document not found.');

  // Collect parent + all replies/enclosures recursively
  const toDelete = [target];
  const queue = [target.DocId];
  while (queue.length) {
    const pid = queue.shift();
    all.forEach(function (d) {
      if (d.ParentDocId === pid && !toDelete.some(function (x) { return x.DocId === d.DocId; })) {
        toDelete.push(d);
        queue.push(d.DocId);
      }
    });
  }

  if (toBool_(payload.previewOnly)) {
    const replyCount = toDelete.filter(function (d) { return d.RecordKind === 'Reply'; }).length;
    const encCount = toDelete.filter(function (d) { return d.RecordKind === 'Enclosure'; }).length;
    return {
      docId: docId,
      docNo: target.DocNo,
      subject: target.Subject,
      totalCount: toDelete.length,
      replyCount: replyCount,
      enclosureCount: encCount
    };
  }

  // Move Drive files to bin first
  toDelete.forEach(function (d) {
    if (d.DriveFileId) {
      try { DriveApp.getFileById(d.DriveFileId).setTrashed(true); } catch (e) { /* already trashed */ }
    }
  });

  // Soft-delete rows so DocNo stays reserved forever
  withLock_(function () {
    const stamp = nowIso_();
    toDelete.forEach(function (d) {
      updateRecordByKey_('Documents', 'DocId', d.DocId, {
        IsDeleted: 'TRUE',
        Visibility: 'Private',
        PubState: 'Draft',
        UpdatedAt: stamp
      });
    });
    logAudit_(ctx.email, ctx.officeId, 'DOC_DELETE', 'Documents', docId, 'Deleted #' + target.DocNo + ' + ' + (toDelete.length - 1) + ' child item(s)');
  });

  try { invalidatePublicCache_(); } catch (e) { /* ignore */ }
  return {
    deletedCount: toDelete.length,
    message: 'Moved "' + target.Subject + '" (#' + target.DocNo + ') and ' + (toDelete.length - 1) + ' linked item(s) to the Drive bin. Number #' + target.DocNo + ' will never be reused.'
  };
}

/* -------------------- Likes (One Per Person / Device) -------------------- */

function toggleDocLike_(docId, personKey) {
  const did = normalizeText_(docId);
  const pkey = normalizeText_(personKey).slice(0, 120);
  if (!did || !pkey) throw new Error('Invalid like request.');
  return withLock_(function () {
    const likes = readRecords_('Likes').filter(function (l) { return l.DocId === did; });
    const existing = likes.find(function (l) { return l.PersonKey === pkey; });
    if (existing) {
      // Remove existing row from Likes sheet
      const sh = ensureSheetSchema_(getDb_(), 'Likes');
      sh.deleteRow(existing._row);
      return { liked: false, count: Math.max(0, likes.length - 1) };
    }
    appendRecord_('Likes', {
      LikeId: newId_('lk'),
      DocId: did,
      PersonKey: pkey,
      CreatedAt: nowIso_()
    });
    return { liked: true, count: likes.length + 1 };
  });
}

/* -------------------- Public Feed Helper -------------------- */

function buildDocsForPublicFeed_() {
  const showUploader = getProp_('SHOW_UPLOADER_PUBLIC', 'TRUE') !== 'FALSE';
  const all = readRecords_('Documents');
  const intsById = {};
  readRecords_('Interventions').forEach(function (i) { intsById[i.InterventionId] = i.Name; });
  const officesById = {};
  readRecords_('Offices').forEach(function (o) { officesById[o.OfficeId] = o.ShortName || o.OfficeName; });
  const likesByDoc = {};
  readRecords_('Likes').forEach(function (l) { likesByDoc[l.DocId] = (likesByDoc[l.DocId] || 0) + 1; });

  const today = todayDateIso_();
  const withdrawnIds = [];
  const childrenByParent = {};

  all.forEach(function (d) {
    const ok = !toBool_(d.IsDeleted) && d.Visibility === 'Public' && d.PubState === 'Published' && isWithinVisibilityWindow_(d, today);
    if (!ok) {
      if (d.DocId) withdrawnIds.push(d.DocId);
      return;
    }
    if (d.ParentDocId) {
      if (!childrenByParent[d.ParentDocId]) childrenByParent[d.ParentDocId] = [];
      childrenByParent[d.ParentDocId].push({
        id: d.DocId,
        docNo: d.DocNo,
        kind: d.RecordKind,
        title: d.Subject,
        fileName: d.FileName,
        issueDate: formatDateDisplay_(d.IssueDate),
        viewUrl: safeDriveUrl_(d.FileUrl),
        downloadUrl: d.DriveFileId ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(d.DriveFileId) : ''
      });
    }
  });

  const docs = all
    .filter(function (d) {
      return (d.RecordKind || 'Document') === 'Document' &&
        !toBool_(d.IsDeleted) &&
        d.Visibility === 'Public' &&
        d.PubState === 'Published' &&
        isWithinVisibilityWindow_(d, today);
    })
    .map(function (d) {
      const kids = childrenByParent[d.DocId] || [];
      return {
        id: d.DocId,
        docNo: d.DocNo,
        serial: '#' + d.DocNo,
        title: d.Subject,
        office: officesById[d.OfficeId] || d.OfficeId,
        format: d.Category || 'Document',
        category: d.Category || '',
        intervention: intsById[d.InterventionId] || '',
        coordinator: d.CoordinatorName || '', // Name ONLY — never phone/email publicly
        issueDate: formatDateDisplay_(d.IssueDate || d.UploadedAt),
        issueDateIso: (d.IssueDate || '').slice(0, 10),
        uploadedAt: d.UploadedAt,
        uploadedDateIso: String(d.UploadedAt || '').slice(0, 10),
        refNo: d.RefNo || '',
        summary: d.Description || '',
        alternateUrl: safeHttpsUrl_(d.AlternateUrl),
        viewUrl: safeDriveUrl_(d.FileUrl),
        downloadUrl: d.DriveFileId ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(d.DriveFileId) : '',
        fileName: d.FileName || '',
        uploaderName: showUploader ? (d.UploadedByName || '') : '',
        uploaderEmail: showUploader ? (d.UploadedByEmail || '') : '',
        likesCount: likesByDoc[d.DocId] || 0,
        enclosures: kids.filter(function (k) { return k.kind === 'Enclosure'; }),
        replies: kids.filter(function (k) { return k.kind === 'Reply'; }),
        searchChildNos: kids.map(function (k) { return k.docNo; }).join(' ')
      };
    });

  return { documents: docs, withdrawnIds: withdrawnIds };
}
