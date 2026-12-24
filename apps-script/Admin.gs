/**
 * DakMitra — Staff Single-ID Management, Category Requests, DEO Block Directory & Owner Tools (Phase 5)
 */

const SCHOOL_GROUPS_ = ['GSSS', 'GHS', 'GMS', 'GPS'];
const DIRECTORY_GROUPS_ = ['BEEOs', 'BPOs', 'GSSS', 'GHS', 'GMS', 'GPS'];

/* -------------------- Indian Phone & UDISE Normalizers -------------------- */

function normalizeIndianWhatsApp_(raw) {
  const digits = String(raw || '').replace(/\D+/g, '');
  let ten = '';
  if (digits.length === 10) ten = digits;
  else if (digits.length === 11 && digits.charAt(0) === '0') ten = digits.slice(1);
  else if (digits.length === 12 && digits.slice(0, 2) === '91') ten = digits.slice(2);
  if (!/^[6-9]\d{9}$/.test(ten)) {
    throw new Error('WhatsApp number must be 10 digits starting with 6, 7, 8, or 9 (e.g. 9816012345).');
  }
  return ten;
}

function normalizeUdiseCode_(raw, required) {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) {
    if (required) throw new Error('UDISE code (11 digits) is required for schools.');
    return '';
  }
  // Restore leading zero dropped by Excel numeric cells (e.g. 2010100101 -> 02010100101)
  const padded = digits.length === 10 ? ('0' + digits) : digits;
  if (!/^\d{11}$/.test(padded)) {
    throw new Error('UDISE code must be exactly 11 digits (got "' + raw + '").');
  }
  return padded;
}

/* -------------------- Single-ID Staff Management -------------------- */

function updateStaffMember_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const personId = normalizeText_(payload.personId);
  const existing = readRecords_('People').find(function (p) { return p.PersonId === personId; });
  if (!existing) throw new Error('Staff record not found.');

  const patch = { UpdatedAt: nowIso_() };
  if (payload.fullName !== undefined) {
    const nm = normalizeText_(payload.fullName);
    if (!nm) throw new Error('Full name is required.');
    patch.FullName = nm;
  }
  if (payload.designation !== undefined) patch.Designation = normalizeText_(payload.designation);
  if (payload.phone !== undefined && String(payload.phone).trim() !== '') {
    patch.Phone = normalizeIndianWhatsApp_(payload.phone);
  }

  return withLock_(function () {
    const updated = updateRecordByKey_('People', 'PersonId', personId, patch);
    logAudit_(ctx.email, ctx.officeId, 'STAFF_UPDATE', 'People', personId, 'Updated staff details');
    return { person: updated, message: 'Updated ' + updated.FullName + ' everywhere.' };
  });
}

function changeStaffEmail_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const personId = normalizeText_(payload.personId);
  const newEmail = normalizeEmail_(payload.newEmail);
  if (!isValidEmail_(newEmail)) throw new Error('Enter a valid new email address.');

  const person = readRecords_('People').find(function (p) { return p.PersonId === personId; });
  if (!person) throw new Error('Staff record not found.');
  assertNotSelfRemoval_(ctx, person.Email);

  const oldEmail = normalizeEmail_(person.Email);
  if (oldEmail === newEmail) throw new Error('New email is the same as the current email.');
  const conflict = readRecords_('People').find(function (p) {
    return p.PersonId !== personId && normalizeEmail_(p.Email) === newEmail && toBool_(p.Active);
  });
  if (conflict) throw new Error('Email "' + newEmail + '" is already used by ' + conflict.FullName + '.');

  return withLock_(function () {
    const stamp = nowIso_();
    updateRecordByKey_('People', 'PersonId', personId, { Email: newEmail, UpdatedAt: stamp });
    // Cascade across Memberships, Interventions, Documents, and LetterActions
    readRecords_('Memberships').forEach(function (m) {
      if (m.PersonId === personId || normalizeEmail_(m.Email) === oldEmail) {
        updateRecordByKey_('Memberships', 'MembershipId', m.MembershipId, { Email: newEmail });
      }
    });
    readRecords_('Interventions').forEach(function (i) {
      const p = {};
      if (normalizeEmail_(i.CoordinatorEmail) === oldEmail) p.CoordinatorEmail = newEmail;
      if (normalizeEmail_(i.AssistantEmail) === oldEmail) p.AssistantEmail = newEmail;
      if (Object.keys(p).length) updateRecordByKey_('Interventions', 'InterventionId', i.InterventionId, p);
    });
    readRecords_('Documents').forEach(function (d) {
      if (normalizeEmail_(d.CoordinatorEmail) === oldEmail) {
        updateRecordByKey_('Documents', 'DocId', d.DocId, { CoordinatorEmail: newEmail, UpdatedAt: stamp });
      }
    });
    readRecords_('LetterActions').forEach(function (a) {
      const p = {};
      if (normalizeEmail_(a.CoordinatorEmail) === oldEmail) p.CoordinatorEmail = newEmail;
      if (normalizeEmail_(a.AssignedByEmail) === oldEmail) p.AssignedByEmail = newEmail;
      if (Object.keys(p).length) updateRecordByKey_('LetterActions', 'ActionId', a.ActionId, p);
    });
    logAudit_(ctx.email, ctx.officeId, 'STAFF_EMAIL_CHANGE', 'People', personId, oldEmail + ' -> ' + newEmail);
    return { message: 'Changed email from ' + oldEmail + ' to ' + newEmail + ' and updated all linked records.' };
  });
}

function removeStaffMember_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const personId = normalizeText_(payload.personId);
  const person = readRecords_('People').find(function (p) { return p.PersonId === personId; });
  if (!person) throw new Error('Staff record not found.');
  assertNotSelfRemoval_(ctx, person.Email);
  assertNotLastAdmin_(person.Email, '');

  return withLock_(function () {
    updateRecordByKey_('People', 'PersonId', personId, { Active: 'FALSE', UpdatedAt: nowIso_() });
    readRecords_('Memberships').forEach(function (m) {
      if (m.PersonId === personId || normalizeEmail_(m.Email) === normalizeEmail_(person.Email)) {
        updateRecordByKey_('Memberships', 'MembershipId', m.MembershipId, { Active: 'FALSE' });
      }
    });
    logAudit_(ctx.email, ctx.officeId, 'STAFF_REMOVE', 'People', personId, 'Deactivated ' + person.Email);
    return { message: 'Removed access for ' + person.FullName + '.' };
  });
}

/* -------------------- Category Requests Approval Queue -------------------- */

function listCategoryRequests_(ctx) {
  requireRole_(ctx, ['Administrator']);
  return {
    requests: readRecords_('CategoryRequests').sort(function (a, b) {
      return String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
    })
  };
}

function resolveCategoryRequest_(ctx, payload) {
  requireRole_(ctx, ['Administrator']);
  const reqId = normalizeText_(payload.requestId);
  const decision = normalizeText_(payload.decision); // 'Approve' | 'Decline'
  const req = readRecords_('CategoryRequests').find(function (r) { return r.RequestId === reqId; });
  if (!req) throw new Error('Category request not found.');
  if (decision !== 'Approve' && decision !== 'Decline') throw new Error('Decision must be Approve or Decline.');

  const resolvedName = normalizeText_(payload.resolvedName) || req.RequestedName;
  return withLock_(function () {
    const stamp = nowIso_();
    if (decision === 'Approve') {
      const cats = readRecords_('Categories');
      if (!cats.some(function (c) { return normalizeText_(c.Name).toLowerCase() === resolvedName.toLowerCase(); })) {
        appendRecord_('Categories', {
          CategoryId: newId_('cat'),
          Name: resolvedName,
          SortOrder: String(cats.length + 1),
          Active: 'TRUE'
        });
      }
      if (req.DocId) {
        updateRecordByKey_('Documents', 'DocId', req.DocId, { Category: resolvedName, UpdatedAt: stamp });
      }
    }
    const updated = updateRecordByKey_('CategoryRequests', 'RequestId', reqId, {
      Status: decision === 'Approve' ? 'Approved' : 'Declined',
      ResolvedName: decision === 'Approve' ? resolvedName : '',
      ResolvedBy: ctx.email,
      ResolvedAt: stamp
    });
    logAudit_(ctx.email, ctx.officeId, 'CATEGORY_REQ_' + decision.toUpperCase(), 'CategoryRequests', reqId, resolvedName);
    return { request: updated, message: decision === 'Approve' ? ('Approved "' + resolvedName + '" and moved document.') : 'Declined category request.' };
  });
}

/* -------------------- DEO Block Directory (Strict Single-Block Isolation) -------------------- */

function isPrivilegedDirAdmin_(ctx) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  return appRole === 'Uploader' || appRole === 'Publisher' || appRole === 'Administrator';
}

function getUserDeoBlock_(ctx) {
  if (isPrivilegedDirAdmin_(ctx)) return '';
  const blk = ctx.activeOffice ? normalizeText_(ctx.activeOffice.blockName) : '';
  return CHAMBA_BLOCKS.indexOf(blk) !== -1 ? blk : '';
}

function assertBlockAccess_(ctx, targetBlock) {
  const cleanBlk = normalizeText_(targetBlock);
  if (CHAMBA_BLOCKS.indexOf(cleanBlk) === -1) {
    throw new Error('Invalid block "' + cleanBlk + '". Choose one of the 15 Chamba educational blocks.');
  }
  const deoBlock = getUserDeoBlock_(ctx);
  if (deoBlock && deoBlock !== cleanBlk) {
    throw new Error('You may only manage directory entries for your own block (' + deoBlock + ').');
  }
  return cleanBlk;
}

function listDirectory_(ctx) {
  const deoBlock = getUserDeoBlock_(ctx);
  const all = readRecords_('Directory').filter(function (d) { return toBool_(d.Active); });
  const visible = deoBlock ? all.filter(function (d) { return d.Block === deoBlock; }) : all;
  return { entries: visible, blocks: CHAMBA_BLOCKS, restrictedBlock: deoBlock };
}

function validateAndBuildDirRow_(ctx, raw) {
  const grp = normalizeText_(raw.group || raw.Group);
  if (DIRECTORY_GROUPS_.indexOf(grp) === -1) {
    throw new Error('Invalid group "' + grp + '". Allowed: ' + DIRECTORY_GROUPS_.join(', '));
  }
  const name = normalizeText_(raw.fullName || raw.name || raw.FullName);
  if (!name) throw new Error('Name is required.');
  const block = assertBlockAccess_(ctx, raw.block || raw.Block);
  const isSchool = SCHOOL_GROUPS_.indexOf(grp) !== -1;
  const udise = normalizeUdiseCode_(raw.udise || raw.UDISE, isSchool);
  const waRaw = normalizeText_(raw.whatsAppNo || raw.whatsapp || raw.WhatsAppNo);
  const wa = waRaw ? normalizeIndianWhatsApp_(waRaw) : '';
  const email = normalizeEmail_(raw.email || raw.Email);
  if (!isValidEmail_(email)) throw new Error('Valid email is required.');
  return {
    Group: grp,
    FullName: name,
    SchoolOrOffice: normalizeText_(raw.schoolOrOffice || raw.school || raw.SchoolOrOffice),
    Block: block,
    UDISE: udise,
    WhatsAppNo: wa,
    Email: email,
    AccessStatus: 'Pending sync',
    Active: 'TRUE',
    UpdatedBy: ctx.email,
    UpdatedAt: nowIso_()
  };
}

function saveDirectoryEntry_(ctx, payload) {
  const rowData = validateAndBuildDirRow_(ctx, payload);
  return withLock_(function () {
    const existing = readRecords_('Directory').find(function (d) {
      return normalizeEmail_(d.Email) === rowData.Email && toBool_(d.Active);
    });
    if (existing) {
      assertBlockAccess_(ctx, existing.Block);
      const u = updateRecordByKey_('Directory', 'EntryId', existing.EntryId, rowData);
      return { entry: u, message: 'Updated directory entry for ' + rowData.Email + '.' };
    }
    const created = appendRecord_('Directory', Object.assign({ EntryId: newId_('dir') }, rowData));
    return { entry: created, message: 'Added directory entry for ' + rowData.Email + '.' };
  });
}

function deleteDirectoryEntry_(ctx, payload) {
  const entryId = normalizeText_(payload.entryId);
  const existing = readRecords_('Directory').find(function (d) { return d.EntryId === entryId; });
  if (!existing) throw new Error('Directory entry not found.');
  assertBlockAccess_(ctx, existing.Block);
  return withLock_(function () {
    updateRecordByKey_('Directory', 'EntryId', entryId, { Active: 'FALSE', AccessStatus: 'Removed', UpdatedAt: nowIso_() });
    return { message: 'Removed ' + existing.FullName + ' from directory.' };
  });
}

function importDirectoryRows_(ctx, payload) {
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  if (!rows.length) throw new Error('No rows found to import.');
  if (rows.length > 1000) throw new Error('Maximum 1,000 rows per import.');

  const errors = [];
  const valid = [];
  rows.forEach(function (r, idx) {
    try {
      valid.push(validateAndBuildDirRow_(ctx, r));
    } catch (err) {
      errors.push({ row: idx + 2, reason: err.message });
    }
  });

  let savedCount = 0;
  let updatedCount = 0;
  if (valid.length) {
    withLock_(function () {
      const existing = readRecords_('Directory');
      const byEmail = {};
      existing.forEach(function (d) { if (toBool_(d.Active)) byEmail[normalizeEmail_(d.Email)] = d; });
      valid.forEach(function (item) {
        const hit = byEmail[item.Email];
        if (hit) {
          updateRecordByKey_('Directory', 'EntryId', hit.EntryId, item);
          updatedCount++;
        } else {
          const created = appendRecord_('Directory', Object.assign({ EntryId: newId_('dir') }, item));
          byEmail[item.Email] = created;
          savedCount++;
        }
      });
      logAudit_(ctx.email, ctx.officeId, 'DIR_IMPORT', 'Directory', '', 'Added ' + savedCount + ', updated ' + updatedCount + ', errors ' + errors.length);
    });
  }

  return {
    added: savedCount,
    updated: updatedCount,
    errors: errors,
    message: 'Imported ' + (savedCount + updatedCount) + ' row(s) (' + savedCount + ' new, ' + updatedCount + ' updated)' + (errors.length ? ', ' + errors.length + ' skipped with errors.' : '.')
  };
}

/* -------------------- Owner Tools (Owner Only) -------------------- */

function requireWebsiteOwner_(ctx) {
  if (!isWebsiteOwner_(ctx.email)) {
    throw new Error('Owner tools are restricted to the Website Owner.');
  }
}

function getOwnerLinks_(ctx) {
  requireWebsiteOwner_(ctx);
  const dbId = getProp_('DATABASE_ID');
  const folderUrl = function (prop) {
    const id = getProp_(prop);
    return id ? 'https://drive.google.com/drive/folders/' + encodeURIComponent(id) : '';
  };
  return {
    databaseUrl: dbId ? 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(dbId) + '/edit' : '',
    rootFolderUrl: folderUrl('ROOT_FOLDER_ID'),
    publicFolderUrl: folderUrl('PUBLIC_FOLDER_ID'),
    privateFolderUrl: folderUrl('PRIVATE_FOLDER_ID'),
    inboxFolderUrl: folderUrl('INBOX_FOLDER_ID'),
    backupsFolderUrl: folderUrl('BACKUPS_FOLDER_ID'),
    status: getSystemStatus_()
  };
}

function pruneOldBackups_(keepCount) {
  const keep = keepCount || 7;
  const backupRootId = getProp_('BACKUPS_FOLDER_ID');
  if (!backupRootId) return { trashed: 0 };
  const parent = DriveApp.getFolderById(backupRootId);
  const folders = [];
  const it = parent.getFolders();
  while (it.hasNext()) {
    const f = it.next();
    if (/^Snapshot-/.test(f.getName())) folders.push(f);
  }
  folders.sort(function (a, b) { return b.getName().localeCompare(a.getName()); });
  let trashed = 0;
  folders.slice(keep).forEach(function (f) {
    try { f.setTrashed(true); trashed++; } catch (e) { /* skip */ }
  });
  return { trashed: trashed };
}

/**
 * 15-minute background trigger: applies IST visibility windows on Drive files
 * and marks directory entries as synced.
 */
function runPeriodicAccessSync() {
  const today = todayDateIso_();
  let revoked = 0;
  readRecords_('Documents').forEach(function (doc) {
    if (toBool_(doc.IsDeleted) || !doc.DriveFileId) return;
    if (doc.Visibility === 'Public' && doc.PubState === 'Published' && !isWithinVisibilityWindow_(doc, today)) {
      try {
        const f = DriveApp.getFileById(doc.DriveFileId);
        f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
        revoked++;
      } catch (e) { /* skip */ }
    }
  });
  let synced = 0;
  withLock_(function () {
    readRecords_('Directory').forEach(function (d) {
      if (toBool_(d.Active) && d.AccessStatus !== 'Synced') {
        updateRecordByKey_('Directory', 'EntryId', d.EntryId, { AccessStatus: 'Synced', UpdatedAt: nowIso_() });
        synced++;
      }
    });
  });
  try { invalidatePublicCache_(); } catch (e) { /* optional */ }
  return { revoked: revoked, synced: synced };
}

function ownerStartAfresh_(ctx, payload) {
  requireWebsiteOwner_(ctx);
  if (normalizeText_(payload.confirmation) !== 'DELETE ALL') {
    throw new Error('Type DELETE ALL exactly to confirm starting afresh.');
  }
  // Always take a backup copy of the database first
  const backup = runNightlyBackup();
  const clearTables = ['Documents', 'LetterActions', 'LetterHistory', 'DiaryRegister', 'DespatchRegister', 'Likes', 'CategoryRequests'];
  const ss = getDb_();
  withLock_(function () {
    clearTables.forEach(function (tbl) {
      const sh = ensureSheetSchema_(ss, tbl);
      if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    });
    const rec = readRecords_('AppMeta').find(function (r) { return r.Key === 'NEXT_DOC_NO'; });
    if (rec) updateRecordByKey_('AppMeta', 'Key', 'NEXT_DOC_NO', { Value: '1', UpdatedAt: nowIso_() });
    logAudit_(ctx.email, ctx.officeId, 'OWNER_START_AFRESH', 'System', '', 'Cleared documents/letters/registers after backup');
  });
  try { invalidatePublicCache_(); } catch (e) { /* optional */ }
  return { backup: backup, message: 'Backup saved and documents/letters/registers reset. Staff, interventions, categories, directory, and addressees were kept.' };
}

function ownerClearLogs_(ctx, payload) {
  requireWebsiteOwner_(ctx);
  if (normalizeText_(payload.confirmation) !== 'DELETE ALL') {
    throw new Error('Type DELETE ALL exactly to confirm clearing logs.');
  }
  runNightlyBackup();
  const ss = getDb_();
  withLock_(function () {
    const sh = ensureSheetSchema_(ss, 'AuditLog');
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  });
  return { message: 'Backup saved and audit logs cleared.' };
}
