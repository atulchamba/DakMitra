/**
 * DakMitra — Web App Entry Points (doGet / doPost) & Trigger Setup
 *
 * All frontend POST calls use Content-Type: text/plain;charset=utf-8 so
 * browsers treat them as simple requests without CORS preflight.
 */

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = normalizeText_(params.action).toLowerCase();

    if (action === 'health') {
      return jsonOutput_({
        ok: true,
        app: APP_CONFIG.NAME,
        district: APP_CONFIG.DISTRICT,
        googleClientId: getPublicGoogleClientId_(),
        time: nowIso_()
      });
    }

    if (action === 'public') {
      let cached = cacheGetChunked_(APP_CONFIG.CACHE.PUBLIC_KEY);
      if (!cached) {
        cached = buildPublicPayload_();
        cachePutChunked_(APP_CONFIG.CACHE.PUBLIC_KEY, cached, APP_CONFIG.CACHE.PUBLIC_TTL_SEC);
      }
      return jsonOutput_(Object.assign({ ok: true, googleClientId: getPublicGoogleClientId_() }, cached));
    }

    return HtmlService.createHtmlOutput(
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="font-family:system-ui,sans-serif;padding:40px;background:#f6f4ef;color:#132a2e">' +
      '<h1>DakMitra API</h1>' +
      '<p>This endpoint serves the DakMitra web app for Samagra Shiksha / DIET Saru, Chamba.</p>' +
      '</body>'
    ).setTitle('DakMitra API');
  } catch (err) {
    return jsonOutput_({ ok: false, error: cleanError_(err) });
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
    const req = parseJsonSafe_(raw, null);
    if (!req || typeof req.action !== 'string') {
      return jsonOutput_({ ok: false, error: 'Invalid JSON request.' });
    }
    const action = req.action;
    const payload = req.payload || {};

    // Unauthenticated auth & public routes
    if (action === 'auth.googleSignIn') return jsonOutput_({ ok: true, result: googleSignIn_(payload.idToken) });
    if (action === 'auth.signOut') return jsonOutput_({ ok: true, result: signOut_(req.session) });
    if (action === 'docs.like') return jsonOutput_({ ok: true, result: toggleDocLike_(payload.docId, payload.personKey) });

    // Passive poll: do NOT extend idle session TTL
    if (action === 'sync.stamp') {
      getSession_(req.session, false);
      return jsonOutput_({ ok: true, result: { stamp: getChangeStamp() } });
    }

    // Authenticated workspace routes (refresh sliding idle TTL)
    const ctx = getSession_(req.session, true);
    const routes = {
      'auth.switchOffice': function () { return switchActiveOffice_(ctx.token, payload.officeId); },
      'workspace.bootstrap': function () { return getWorkspaceBootstrap_(ctx); },
      'inward.save': function () { return saveInwardEntry_(ctx, payload); },
      'inward.verifyOcr': function () { return verifyInwardOcr_(ctx, payload); },
      'verbal.save': function () { return saveVerbalDirection_(ctx, payload); },
      'verbal.status': function () { return updateVerbalStatus_(ctx, payload); },
      'outward.dispatch': function () { return saveOutwardDispatch_(ctx, payload); },
      'outward.recipientStatus': function () { return updateRecipientStatus_(ctx, payload); },
      'search.archive': function () { return searchOfficeArchive_(ctx, payload); },
      'ai.ocrInward': function () { return ocrInwardScan_(ctx, payload); },
      'ai.analyzeReplyRef': function () { return analyzeReplyReference_(ctx, payload); },
      'ai.draft': function () { return generateAiDraft_(ctx, payload); },
      'draft.approve': function () { return approveDraft_(ctx, payload); },
      'office.saveLetterhead': function () { return saveOfficeLetterhead_(ctx, payload); },
      'office.uploadAsset': function () { return uploadOfficeAsset_(ctx, payload); },
      'intervention.save': function () { return saveIntervention_(ctx, payload); },
      'people.addMembership': function () { return addPersonMembership_(ctx, payload); },
      'recipients.save': function () { return saveRecipientsApi_(ctx, payload); },
      'auth.checkEmail': function () { return checkEmailAccess_(ctx, payload.email); },
      'docs.list': function () { return listDocuments_(ctx, payload); },
      'docs.upload': function () { return uploadDocument_(ctx, payload); },
      'docs.update': function () { return updateDocument_(ctx, payload); },
      'docs.addEnclosure': function () { return addEnclosure_(ctx, payload); },
      'docs.delete': function () { return deleteDocument_(ctx, payload); },
      'letters.list': function () { return listLetterActions_(ctx); },
      'letters.assign': function () { return assignLetterForAction_(ctx, payload); },
      'letters.problem': function () { return reportReceiptProblem_(ctx, payload); },
      'letters.reassign': function () { return reassignLetter_(ctx, payload); },
      'letters.atr': function () { return reportLetterAtr_(ctx, payload); },
      'letters.review': function () { return reviewLetterAction_(ctx, payload); },
      'letters.newLetter': function () { return createNewLetterForReview_(ctx, payload); },
      'letters.checkRanges': function () { return resolveDocNumbersForUser_(ctx, payload.raw || ''); },
      'letters.saveSource': function () { return saveLetterSource_(ctx, payload); },
      'diary.queue': function () { return listUnnumberedDiary_(ctx); },
      'diary.assignNo': function () { return assignDiaryNumber_(ctx, payload); },
      'despatch.issue': function () { return recordDespatchIssue_(ctx, payload); },
      'despatch.uploadSigned': function () { return uploadFinalSignedLetter_(ctx, payload); },
      'addressees.list': function () { return listAddressees_(); },
      'addressees.save': function () { return saveAddressee_(ctx, payload); },
      'staff.update': function () { return updateStaffMember_(ctx, payload); },
      'staff.changeEmail': function () { return changeStaffEmail_(ctx, payload); },
      'staff.remove': function () { return removeStaffMember_(ctx, payload); },
      'categoryRequests.list': function () { return listCategoryRequests_(ctx); },
      'categoryRequests.resolve': function () { return resolveCategoryRequest_(ctx, payload); },
      'directory.list': function () { return listDirectory_(ctx); },
      'directory.save': function () { return saveDirectoryEntry_(ctx, payload); },
      'directory.delete': function () { return deleteDirectoryEntry_(ctx, payload); },
      'directory.import': function () { return importDirectoryRows_(ctx, payload); },
      'owner.links': function () { return getOwnerLinks_(ctx); },
      'owner.refreshAccess': function () { requireWebsiteOwner_(ctx); return runPeriodicAccessSync(); },
      'owner.installTriggers': function () { requireWebsiteOwner_(ctx); return installAllTriggers(); },
      'owner.backupNow': function () { requireWebsiteOwner_(ctx); return runNightlyBackup(); },
      'owner.startAfresh': function () { return ownerStartAfresh_(ctx, payload); },
      'owner.clearLogs': function () { return ownerClearLogs_(ctx, payload); }
    };

    if (!Object.prototype.hasOwnProperty.call(routes, action)) {
      return jsonOutput_({ ok: false, error: 'Unknown action: ' + action });
    }
    const result = routes[action]();
    return jsonOutput_({ ok: true, result: result });
  } catch (err) {
    return jsonOutput_({ ok: false, error: cleanError_(err) });
  }
}

/**
 * Installs the 5-minute atomic public feed warm-up trigger. Safe to re-run.
 */
function installWarmupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === APP_CONFIG.WARMUP.HANDLER) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(APP_CONFIG.WARMUP.HANDLER)
    .timeBased()
    .everyMinutes(APP_CONFIG.WARMUP.INTERVAL_MINUTES)
    .create();
  warmPublicCache();
}
