/**
 * PatraSetu — Google Sheets Database Layer & Workspace Bootstrapper
 *
 * Run initializeWorkspace() ONCE from the Apps Script editor after creating
 * the project. It creates (or reuses) the master spreadsheet and Drive folder
 * hierarchy, builds all 13 normalized tabs, and seeds the pilot offices,
 * categories, and owner Admin membership.
 */

function getDb_() {
  const id = getProp_('DATABASE_ID');
  if (!id) throw new Error('Database not initialized. Run initializeWorkspace() first.');
  return SpreadsheetApp.openById(id);
}

function getOrCreateFolder_(parent, name) {
  const found = parent.getFoldersByName(name);
  if (found.hasNext()) return found.next();
  return parent.createFolder(name);
}

function ensureSheetSchema_(ss, tableKey) {
  const def = SCHEMA[tableKey];
  if (!def) throw new Error('Unknown table: ' + tableKey);
  let sh = ss.getSheetByName(def.name);
  if (!sh) sh = ss.insertSheet(def.name);

  const width = def.headers.length;
  const currentHeaders = sh.getLastRow() >= 1
    ? sh.getRange(1, 1, 1, Math.max(width, sh.getLastColumn())).getValues()[0]
    : [];

  let needsHeader = currentHeaders.length < width;
  if (!needsHeader) {
    for (let i = 0; i < width; i++) {
      if (String(currentHeaders[i] || '').trim() !== def.headers[i]) {
        needsHeader = true;
        break;
      }
    }
  }
  if (needsHeader) {
    const headerRange = sh.getRange(1, 1, 1, width);
    headerRange.setValues([def.headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#132a2e');
    headerRange.setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.setColumnWidths(1, width, 155);
    // Enforce plain-text formatting once when schema is initialized/migrated
    (def.textCols || []).forEach(function (colName) {
      const idx = def.headers.indexOf(colName);
      if (idx !== -1) {
        sh.getRange(2, idx + 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('@');
      }
    });
  }
  return sh;
}

/**
 * One-time bootstrapper. Safe to re-run without duplicating seed rows.
 */
function initializeWorkspace() {
  return withLock_(function () {
    const ownerEmail = normalizeEmail_(Session.getEffectiveUser().getEmail());
    if (!ownerEmail) throw new Error('Could not detect effective Google account email.');

    // 1. Drive folder hierarchy
    let rootFolder;
    const existingRoot = getProp_('ROOT_FOLDER_ID');
    if (existingRoot) {
      rootFolder = DriveApp.getFolderById(existingRoot);
    } else {
      rootFolder = DriveApp.createFolder('PatraSetu — ' + APP_CONFIG.DISTRICT);
      setProp_('ROOT_FOLDER_ID', rootFolder.getId());
    }
    const folders = {
      PUBLIC_FOLDER_ID: getOrCreateFolder_(rootFolder, 'Public Circulars').getId(),
      PRIVATE_FOLDER_ID: getOrCreateFolder_(rootFolder, 'Internal Records').getId(),
      INBOX_FOLDER_ID: getOrCreateFolder_(rootFolder, 'Scan Inbox').getId(),
      OFFICES_FOLDER_ID: getOrCreateFolder_(rootFolder, 'Offices').getId(),
      BACKUPS_FOLDER_ID: getOrCreateFolder_(rootFolder, 'Backups').getId()
    };
    Object.keys(folders).forEach(function (k) { setProp_(k, folders[k]); });

    // 2. Master Spreadsheet
    let ss;
    const existingDb = getProp_('DATABASE_ID');
    if (existingDb) {
      ss = SpreadsheetApp.openById(existingDb);
    } else {
      ss = SpreadsheetApp.create('PatraSetu Database — ' + APP_CONFIG.DISTRICT);
      DriveApp.getFileById(ss.getId()).moveTo(rootFolder);
      setProp_('DATABASE_ID', ss.getId());
    }

    // 3. Build every schema tab
    Object.keys(SCHEMA).forEach(function (key) {
      ensureSheetSchema_(ss, key);
    });
    const defaultSheet = ss.getSheetByName('Sheet1');
    if (defaultSheet && ss.getSheets().length > 1) {
      ss.deleteSheet(defaultSheet);
    }

    // 4. Seed pilot Offices (idempotent)
    const officesParent = DriveApp.getFolderById(folders.OFFICES_FOLDER_ID);
    const existingOffices = readRecords_('Offices');
    const seenOfficeIds = {};
    existingOffices.forEach(function (o) { seenOfficeIds[o.OfficeId] = true; });
    const stamp = nowIso_();

    getSeedOffices_().forEach(function (seed) {
      if (seenOfficeIds[seed.OfficeId]) return;
      const folder = getOrCreateFolder_(officesParent, seed.ShortName);
      appendRecord_('Offices', Object.assign({}, seed, {
        Phone: '',
        Email: '',
        LogoUrl: '',
        DriveFolderId: folder.getId(),
        Active: 'TRUE',
        UpdatedAt: stamp
      }));
    });

    // 5. Seed default Categories (idempotent)
    if (readRecords_('Categories').length === 0) {
      DEFAULT_CATEGORIES.forEach(function (cat, idx) {
        appendRecord_('Categories', {
          CategoryId: 'cat-' + String(idx + 1).padStart(2, '0'),
          Name: cat,
          SortOrder: idx + 1,
          Active: 'TRUE'
        });
      });
    }

    // 6. Seed Owner as Admin in both District HQ offices (idempotent)
    const existingPeople = readRecords_('People');
    let owner = existingPeople.find(function (p) { return normalizeEmail_(p.Email) === ownerEmail; });
    if (!owner) {
      owner = {
        PersonId: 'usr-owner',
        FullName: 'System Administrator',
        Email: ownerEmail,
        Phone: '',
        Designation: 'Administrator',
        Active: 'TRUE',
        CreatedAt: stamp,
        UpdatedAt: stamp
      };
      appendRecord_('People', owner);
    }

    const memberships = readRecords_('Memberships');
    ['off-dpo-chamba', 'off-diet-saru'].forEach(function (offId, i) {
      const exists = memberships.some(function (m) {
        return normalizeEmail_(m.Email) === ownerEmail && m.OfficeId === offId;
      });
      if (!exists) {
        appendRecord_('Memberships', {
          MembershipId: newId_('mem'),
          PersonId: owner.PersonId,
          Email: ownerEmail,
          OfficeId: offId,
          Role: 'Admin',
          TitleAtOffice: i === 0 ? 'Nodal Administrator' : 'DIET Administrator',
          IsPrimary: i === 0 ? 'TRUE' : 'FALSE',
          CanApproveDraft: 'TRUE',
          Active: 'TRUE',
          AddedAt: stamp
        });
      }
    });

    logAudit_(ownerEmail, 'off-dpo-chamba', 'WORKSPACE_INIT', 'System', ss.getId(), 'Initialized PatraSetu workspace');
    Logger.log('PatraSetu ready! Database: ' + ss.getUrl());
    Logger.log('Root Drive folder: ' + rootFolder.getUrl());
    return { databaseUrl: ss.getUrl(), rootFolderUrl: rootFolder.getUrl(), ownerEmail: ownerEmail };
  });
}

function readRecords_(tableKey) {
  const def = SCHEMA[tableKey];
  const sh = ensureSheetSchema_(getDb_(), tableKey);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  const values = sh.getRange(2, 1, lastRow - 1, def.headers.length).getValues();
  const out = [];
  for (let r = 0; r < values.length; r++) {
    const row = values[r];
    if (!row[0] && row[0] !== 0) continue;
    const obj = { _row: r + 2 };
    for (let c = 0; c < def.headers.length; c++) {
      const val = row[c];
      obj[def.headers[c]] = val instanceof Date
        ? Utilities.formatDate(val, APP_CONFIG.TIME_ZONE, 'yyyy-MM-dd')
        : String(val == null ? '' : val);
    }
    out.push(obj);
  }
  return out;
}

function appendRecord_(tableKey, record) {
  const def = SCHEMA[tableKey];
  const sh = ensureSheetSchema_(getDb_(), tableKey);
  const row = def.headers.map(function (h) {
    return record[h] == null ? '' : String(record[h]);
  });
  const nextRow = Math.max(2, sh.getLastRow() + 1);
  if (nextRow > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), 200);
    (def.textCols || []).forEach(function (colName) {
      const idx = def.headers.indexOf(colName);
      if (idx !== -1) sh.getRange(nextRow, idx + 1, 200, 1).setNumberFormat('@');
    });
  }
  sh.getRange(nextRow, 1, 1, def.headers.length).setValues([row]);
  return Object.assign({ _row: nextRow }, record);
}

function updateRecordByKey_(tableKey, keyCol, keyVal, patch) {
  const def = SCHEMA[tableKey];
  const keyIdx = def.headers.indexOf(keyCol);
  if (keyIdx === -1) throw new Error('Key column not found: ' + keyCol);
  const sh = ensureSheetSchema_(getDb_(), tableKey);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return null;

  const vals = sh.getRange(2, 1, lastRow - 1, def.headers.length).getValues();
  for (let r = 0; r < vals.length; r++) {
    if (String(vals[r][keyIdx]) === String(keyVal)) {
      const updated = {};
      def.headers.forEach(function (h, c) {
        const nextVal = Object.prototype.hasOwnProperty.call(patch, h)
          ? (patch[h] == null ? '' : String(patch[h]))
          : vals[r][c];
        vals[r][c] = nextVal;
        updated[h] = nextVal instanceof Date
          ? Utilities.formatDate(nextVal, APP_CONFIG.TIME_ZONE, 'yyyy-MM-dd')
          : String(nextVal == null ? '' : nextVal);
      });
      sh.getRange(r + 2, 1, 1, def.headers.length).setValues([vals[r]]);
      return updated;
    }
  }
  return null;
}

/**
 * Blocks duplicate Diary / Dispatch numbers within the same (OfficeId, Year).
 */
function assertUniqueRegisterNo_(tableKey, officeId, year, numberField, registerNo, ignoreIdField, ignoreIdValue) {
  const targetNo = normalizeRegNo_(registerNo);
  if (!targetNo) throw new Error(numberField + ' is required and must be entered manually.');
  const rows = readRecords_(tableKey);
  const dup = rows.find(function (row) {
    if (ignoreIdField && row[ignoreIdField] === ignoreIdValue) return false;
    return row.OfficeId === officeId &&
      String(row.Year) === String(year) &&
      normalizeRegNo_(row[numberField]) === targetNo;
  });
  if (dup) {
    throw new Error(
      'Duplicate ' + numberField + ' "' + targetNo + '" already exists in this office for ' + year +
      ' (Subject: ' + (dup.Subject || 'untitled') + ').'
    );
  }
  return targetNo;
}

function logAudit_(actorEmail, officeId, action, targetType, targetId, details) {
  try {
    appendRecord_('AuditLog', {
      LogId: newId_('log'),
      Timestamp: nowIso_(),
      ActorEmail: actorEmail || '',
      OfficeId: officeId || '',
      Action: action || '',
      TargetType: targetType || '',
      TargetId: targetId || '',
      Details: String(details || '').slice(0, 500)
    });
    bumpChangeStamp_();
  } catch (e) {
    console.error('Audit log write skipped: ' + e.message);
  }
}

/**
 * Ensures an intervention has its own Drive folder nested under its office folder.
 */
function ensureInterventionFolder_(officeId, interventionName, existingFolderId) {
  if (existingFolderId) {
    try { return DriveApp.getFolderById(existingFolderId).getId(); } catch (e) { /* recreate below */ }
  }
  const office = readRecords_('Offices').find(function (o) { return o.OfficeId === officeId; });
  const parent = office && office.DriveFolderId
    ? DriveApp.getFolderById(office.DriveFolderId)
    : DriveApp.getFolderById(getProp_('OFFICES_FOLDER_ID'));
  const intRoot = getOrCreateFolder_(parent, 'Interventions');
  return getOrCreateFolder_(intRoot, normalizeText_(interventionName).slice(0, 90) || 'General').getId();
}
