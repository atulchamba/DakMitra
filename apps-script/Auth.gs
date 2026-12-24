/**
 * DakMitra — Sign in with Google & Multi-Office Session Layer
 *
 * Designed for phones and multi-office staff (one person may belong to
 * two or more offices, e.g., DIET Saru + DPO Samagra Shiksha Chamba).
 * - Verifies Google Identity Services (GIS) ID tokens server-side via tokeninfo.
 * - Enforces matching GOOGLE_CLIENT_ID audience, valid issuer, expiry, and verified email.
 * - Allows only emails registered & active in the People / Memberships sheets.
 * - Sessions expire after 6 hours idle or 14 hours max age.
 * - Passive polling calls (changeStamp) do NOT extend the idle session timer.
 */

function getPublicGoogleClientId_() {
  return normalizeText_(getProp_('GOOGLE_CLIENT_ID'));
}

function getActiveMembershipsForEmail_(email) {
  const clean = normalizeEmail_(email);
  if (!isValidEmail_(clean)) return { person: null, memberships: [] };
  const person = readRecords_('People').find(function (p) {
    return normalizeEmail_(p.Email) === clean && toBool_(p.Active);
  });
  if (!person) return { person: null, memberships: [] };

  const officesById = {};
  readRecords_('Offices').forEach(function (o) {
    if (toBool_(o.Active)) officesById[o.OfficeId] = o;
  });

  const memberships = readRecords_('Memberships')
    .filter(function (m) {
      return (m.PersonId === person.PersonId || normalizeEmail_(m.Email) === clean) &&
        toBool_(m.Active) &&
        !!officesById[m.OfficeId];
    })
    .map(function (m) {
      const o = officesById[m.OfficeId];
      return {
        membershipId: m.MembershipId,
        officeId: m.OfficeId,
        officeName: o.OfficeName,
        shortName: o.ShortName,
        officeType: o.OfficeType,
        blockName: o.BlockName,
        role: m.Role,
        titleAtOffice: m.TitleAtOffice || person.Designation,
        isPrimary: toBool_(m.IsPrimary),
        canApproveDraft: toBool_(m.CanApproveDraft) || normalizeAppRole_(m.Role) === 'Publisher' || normalizeAppRole_(m.Role) === 'Administrator',
        primaryColor: o.PrimaryColor || '#0e5a4f',
        accentColor: o.AccentColor || '#e39a1b'
      };
    })
    .sort(function (a, b) { return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0); });

  return { person: person, memberships: memberships };
}

function verifyGoogleIdToken_(idToken) {
  const token = normalizeText_(idToken);
  if (!token || token.split('.').length !== 3) {
    throw new Error('Invalid Google sign-in token. Please try again.');
  }

  const expectedClientId = getPublicGoogleClientId_();
  if (!expectedClientId) {
    throw new Error('GOOGLE_CLIENT_ID is not set in Apps Script Project Properties.');
  }

  const url = APP_CONFIG.AUTH.TOKENINFO_URL + '?id_token=' + encodeURIComponent(token);
  const res = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw new Error('Google sign-in could not be verified. Please sign in again.');
  }

  const info = parseJsonSafe_(res.getContentText(), null);
  if (!info) {
    throw new Error('Invalid response while verifying Google sign-in.');
  }

  const aud = normalizeText_(info.aud);
  if (!constantTimeEquals_(aud, expectedClientId)) {
    throw new Error('Google sign-in client ID mismatch. Check GOOGLE_CLIENT_ID settings.');
  }

  const iss = normalizeText_(info.iss);
  if (APP_CONFIG.AUTH.ISSUERS.indexOf(iss) === -1) {
    throw new Error('Untrusted Google token issuer.');
  }

  const expSec = Number(info.exp);
  if (!isFinite(expSec) || (expSec * 1000) <= Date.now()) {
    throw new Error('Google sign-in token has expired. Please try again.');
  }

  const verified = info.email_verified === true || String(info.email_verified).toLowerCase() === 'true';
  const email = normalizeEmail_(info.email);
  if (!verified || !isValidEmail_(email)) {
    throw new Error('Your Google account email is not verified.');
  }

  return { email: email, name: normalizeText_(info.name) };
}

function googleSignIn_(idToken) {
  const identity = verifyGoogleIdToken_(idToken);
  const clean = identity.email;

  const resolved = getActiveMembershipsForEmail_(clean);
  if (!resolved.person || !resolved.memberships.length) {
    throw new Error('The Google account "' + clean + '" is not registered with any active DakMitra office. Ask your office admin to add it.');
  }

  const cache = CacheService.getScriptCache();
  const token = sha256Hex_(Utilities.getUuid() + ':' + clean + ':' + Date.now() + ':' + Utilities.getUuid());
  const activeOffice = resolved.memberships[0];
  const sessionObj = {
    token: token,
    personId: resolved.person.PersonId,
    email: clean,
    fullName: resolved.person.FullName,
    activeOfficeId: activeOffice.officeId,
    createdAt: Date.now()
  };
  cache.put(APP_CONFIG.SESSION.CACHE_PREFIX + token, JSON.stringify(sessionObj), APP_CONFIG.SESSION.TTL_SECONDS);
  logAudit_(clean, activeOffice.officeId, 'SIGN_IN_GOOGLE', 'Person', resolved.person.PersonId, 'Signed in with Google');

  return {
    session: token,
    user: {
      personId: resolved.person.PersonId,
      fullName: resolved.person.FullName,
      email: clean,
      designation: resolved.person.Designation
    },
    activeOfficeId: activeOffice.officeId,
    memberships: resolved.memberships
  };
}

function getSession_(token, touchIdle) {
  const clean = String(token || '').trim();
  if (!/^[a-f0-9]{64}$/.test(clean)) {
    throw new Error('Your session has ended. Please sign in with Google.');
  }
  const cache = CacheService.getScriptCache();
  const key = APP_CONFIG.SESSION.CACHE_PREFIX + clean;
  const sess = parseJsonSafe_(cache.get(key), null);
  if (!sess) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if ((Date.now() - sess.createdAt) > APP_CONFIG.SESSION.MAX_AGE_MS) {
    cache.remove(key);
    throw new Error('Daily session limit reached. Please sign in again.');
  }

  const resolved = getActiveMembershipsForEmail_(sess.email);
  if (!resolved.person || !resolved.memberships.length) {
    cache.remove(key);
    throw new Error('Your office access has changed. Please contact your administrator.');
  }

  let active = resolved.memberships.find(function (m) { return m.officeId === sess.activeOfficeId; });
  if (!active) {
    active = resolved.memberships[0];
    sess.activeOfficeId = active.officeId;
  }

  // Only refresh idle TTL on real user actions (never on background changeStamp polling)
  if (touchIdle) {
    cache.put(key, JSON.stringify(sess), APP_CONFIG.SESSION.TTL_SECONDS);
  }

  return {
    token: clean,
    person: resolved.person,
    memberships: resolved.memberships,
    activeOffice: active,
    officeId: active.officeId,
    email: sess.email,
    role: active.role,
    appRole: normalizeAppRole_(active.role),
    isDiaryClerk: isDiaryClerkFor_(resolved.person, active),
    isDespatchClerk: isDespatchClerkFor_(resolved.person, active),
    isWebsiteOwner: isWebsiteOwner_(sess.email),
    canApproveDraft: active.canApproveDraft
  };
}

function normalizeAppRole_(role) {
  const r = normalizeText_(role).toLowerCase();
  if (r === 'admin' || r === 'administrator') return 'Administrator';
  if (r === 'officer' || r === 'publisher') return 'Publisher';
  if (r === 'uploader' || r === 'clerk' || r === 'coordinator' || r === 'assistant') return 'Uploader';
  return '';
}

function isDiaryClerkFor_(person, activeOffice) {
  const text = [person && person.Designation, activeOffice && activeOffice.titleAtOffice].join(' ').toLowerCase();
  if (/diary/.test(text)) return true;
  const email = normalizeEmail_(person && person.Email);
  if (!email) return false;
  return readRecords_('Interventions').some(function (i) {
    return toBool_(i.Active) &&
      /^diary$/i.test(normalizeText_(i.Name)) &&
      (normalizeEmail_(i.CoordinatorEmail) === email || normalizeEmail_(i.AssistantEmail) === email);
  });
}

function isDespatchClerkFor_(person, activeOffice) {
  const text = [person && person.Designation, activeOffice && activeOffice.titleAtOffice].join(' ').toLowerCase();
  if (/d[ei]spatch/.test(text)) return true;
  const email = normalizeEmail_(person && person.Email);
  if (!email) return false;
  return readRecords_('Interventions').some(function (i) {
    return toBool_(i.Active) &&
      /^d[ei]spatch$/i.test(normalizeText_(i.Name)) &&
      (normalizeEmail_(i.CoordinatorEmail) === email || normalizeEmail_(i.AssistantEmail) === email);
  });
}

function isWebsiteOwner_(email) {
  const owner = normalizeEmail_(getProp_('OWNER_EMAIL'));
  return !!owner && normalizeEmail_(email) === owner;
}

function assertNotSelfRemoval_(ctx, targetEmail) {
  if (normalizeEmail_(ctx.email) === normalizeEmail_(targetEmail)) {
    throw new Error('You cannot remove your own access or change your own email address.');
  }
}

function assertNotLastAdmin_(targetEmail, officeId) {
  const clean = normalizeEmail_(targetEmail);
  const admins = readRecords_('Memberships').filter(function (m) {
    return toBool_(m.Active) &&
      (!officeId || m.OfficeId === officeId) &&
      normalizeAppRole_(m.Role) === 'Administrator';
  });
  const remaining = admins.filter(function (m) { return normalizeEmail_(m.Email) !== clean; });
  if (!remaining.length) {
    throw new Error('At least one active Administrator must remain. Promote another person before removing or downgrading this Administrator.');
  }
}

function switchActiveOffice_(token, targetOfficeId) {
  const ctx = getSession_(token, true);
  const match = ctx.memberships.find(function (m) { return m.officeId === targetOfficeId; });
  if (!match) throw new Error('You do not belong to the requested office.');

  const cache = CacheService.getScriptCache();
  const key = APP_CONFIG.SESSION.CACHE_PREFIX + ctx.token;
  const sess = parseJsonSafe_(cache.get(key), null);
  if (sess) {
    sess.activeOfficeId = targetOfficeId;
    cache.put(key, JSON.stringify(sess), APP_CONFIG.SESSION.TTL_SECONDS);
  }
  return {
    activeOfficeId: targetOfficeId,
    activeOffice: match,
    memberships: ctx.memberships
  };
}

function signOut_(token) {
  const clean = String(token || '').trim();
  if (/^[a-f0-9]{64}$/.test(clean)) {
    CacheService.getScriptCache().remove(APP_CONFIG.SESSION.CACHE_PREFIX + clean);
  }
  return { signedOut: true };
}

function requireRole_(ctx, allowedRoles) {
  const appRole = ctx.appRole || normalizeAppRole_(ctx.role);
  const allowed = allowedRoles.map(function (r) { return normalizeAppRole_(r) || r; });
  if (allowedRoles.indexOf(ctx.role) === -1 && allowed.indexOf(appRole) === -1) {
    throw new Error('This action requires role: ' + allowedRoles.join(' or ') + '.');
  }
}

function isDistrictAdmin_(ctx) {
  return ctx.memberships.some(function (m) {
    return normalizeAppRole_(m.role) === 'Administrator' && (m.officeType === 'District' || m.officeType === 'DIET');
  });
}
