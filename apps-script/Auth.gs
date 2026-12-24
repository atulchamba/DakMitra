/**
 * PatraSetu — Email + OTP Authentication & Multi-Office Session Layer
 *
 * Designed for phones and multi-office staff (one person may belong to
 * two or more offices, e.g., DIET Saru + DPO Samagra Shiksha Chamba).
 * - Sends a 6-digit OTP to registered email addresses only.
 * - Stores SHA-256(salt + otp) in CacheService (10-min TTL, max 5 attempts, 60s resend cooldown).
 * - Sessions expire after 6 hours idle or 14 hours max age.
 * - Passive polling calls (changeStamp) do NOT extend the idle session timer.
 */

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
        canApproveDraft: toBool_(m.CanApproveDraft) || m.Role === 'Officer' || m.Role === 'Admin',
        primaryColor: o.PrimaryColor || '#132a2e',
        accentColor: o.AccentColor || '#b5452e'
      };
    })
    .sort(function (a, b) { return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0); });

  return { person: person, memberships: memberships };
}

function requestOtp_(email) {
  const clean = normalizeEmail_(email);
  if (!isValidEmail_(clean)) throw new Error('Please enter a valid email address.');

  const resolved = getActiveMembershipsForEmail_(clean);
  if (!resolved.person || !resolved.memberships.length) {
    throw new Error('This email is not registered with any active PatraSetu office. Ask your office admin to add you.');
  }

  const cache = CacheService.getScriptCache();
  const key = APP_CONFIG.OTP.CACHE_PREFIX + sha256Hex_(clean).slice(0, 24);
  const existing = parseJsonSafe_(cache.get(key), null);
  const now = Date.now();

  if (existing && (now - existing.sentAt) < APP_CONFIG.OTP.RESEND_COOLDOWN_SEC * 1000) {
    const wait = Math.ceil((APP_CONFIG.OTP.RESEND_COOLDOWN_SEC * 1000 - (now - existing.sentAt)) / 1000);
    throw new Error('Please wait ' + wait + ' seconds before requesting another OTP.');
  }

  const otp = generateNumericOtp_(APP_CONFIG.OTP.DIGITS);
  const salt = Utilities.getUuid();
  const record = {
    salt: salt,
    hash: sha256Hex_(salt + ':' + otp),
    attempts: 0,
    sentAt: now
  };
  cache.put(key, JSON.stringify(record), APP_CONFIG.OTP.TTL_SECONDS);

  const officeList = resolved.memberships.map(function (m) { return m.shortName; }).join(', ');
  const subject = 'PatraSetu sign-in OTP: ' + otp;
  const body =
    'Namaste ' + resolved.person.FullName + ',\n\n' +
    'Your one-time sign-in code for PatraSetu (' + officeList + ') is:\n\n' +
    '    ' + otp + '\n\n' +
    'This code expires in 10 minutes. Do not share it with anyone.\n\n' +
    '— PatraSetu · Samagra Shiksha Chamba';

  MailApp.sendEmail({ to: clean, subject: subject, body: body });
  return {
    sent: true,
    email: clean,
    expiresInSec: APP_CONFIG.OTP.TTL_SECONDS,
    cooldownSec: APP_CONFIG.OTP.RESEND_COOLDOWN_SEC
  };
}

function verifyOtp_(email, otpInput) {
  const clean = normalizeEmail_(email);
  const otp = String(otpInput || '').replace(/\D/g, '');
  if (!isValidEmail_(clean)) throw new Error('Enter a valid email address.');
  if (otp.length !== APP_CONFIG.OTP.DIGITS) throw new Error('Enter the 6-digit OTP sent to your email.');

  const cache = CacheService.getScriptCache();
  const key = APP_CONFIG.OTP.CACHE_PREFIX + sha256Hex_(clean).slice(0, 24);
  const record = parseJsonSafe_(cache.get(key), null);
  if (!record) throw new Error('OTP expired or not requested. Please request a new code.');

  if (record.attempts >= APP_CONFIG.OTP.MAX_ATTEMPTS) {
    cache.remove(key);
    throw new Error('Too many wrong attempts. Please request a fresh OTP.');
  }

  const candidateHash = sha256Hex_(record.salt + ':' + otp);
  if (!constantTimeEquals_(candidateHash, record.hash)) {
    record.attempts++;
    cache.put(key, JSON.stringify(record), APP_CONFIG.OTP.TTL_SECONDS);
    const left = Math.max(0, APP_CONFIG.OTP.MAX_ATTEMPTS - record.attempts);
    throw new Error('Incorrect OTP. ' + left + ' attempt' + (left === 1 ? '' : 's') + ' remaining.');
  }

  cache.remove(key);
  const resolved = getActiveMembershipsForEmail_(clean);
  if (!resolved.person || !resolved.memberships.length) {
    throw new Error('No active office membership found for this account.');
  }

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
  logAudit_(clean, activeOffice.officeId, 'SIGN_IN_OTP', 'Person', resolved.person.PersonId, 'Signed in via email OTP');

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
    throw new Error('Your session has ended. Please sign in with Email + OTP.');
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
    canApproveDraft: active.canApproveDraft
  };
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
  if (allowedRoles.indexOf(ctx.role) === -1) {
    throw new Error('This action requires role: ' + allowedRoles.join(' or ') + '.');
  }
}

function isDistrictAdmin_(ctx) {
  return ctx.memberships.some(function (m) {
    return m.role === 'Admin' && (m.officeType === 'District' || m.officeType === 'DIET');
  });
}
