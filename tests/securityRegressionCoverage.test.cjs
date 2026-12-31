'use strict';

// Every published vulnerability must have a regression test, or a recorded
// reason why it does not.
//
// WeKan publishes its fixed vulnerabilities at https://wekan.fi/hall-of-fame/ ,
// each with a name. Whether a given one still has a test guarding it was, until
// this file, unanswerable: some suites name the vulnerability they belong to,
// most do not, and the Hall of Fame lives in a different repository that CI
// never checks out. So "are the security tests enough" could only be answered by
// reading 58 pages and 300 suites by hand, which means in practice it was never
// answered at all - and a regression test that quietly stops existing is worth
// nothing, which is the failure mode tests/testsAreRegistered.test.cjs already
// caught once (two *bleed suites had drifted out of the mocha index).
//
// So the list lives HERE, in the repository that has the tests, and this guard
// keeps the two in step:
//
//   * GUARDED   - the vulnerability is named by at least one test file, and that
//                 file still exists. Naming is the whole mechanism: a test that
//                 does not say which published vulnerability it belongs to
//                 cannot be checked against the published list.
//   * RECORDED  - no test names it, and the reason is written down. This is the
//                 CHANGELOG's "TODO Later" pattern applied to tests: a gap with
//                 a reason is a decision, a gap without one is a surprise.
//
// The list may only move in one direction. Adding a vulnerability to RECORDED is
// allowed and expected when it is published; moving one from RECORDED to GUARDED
// is the work. The count below fails if RECORDED grows, so a new vulnerability
// cannot be published with no test and no note.
//
// Run: node tests/securityRegressionCoverage.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SUITE_DIRS = ['tests', 'server/lib/tests', 'client/lib/tests'];
const HOF = path.join(ROOT, '.tools', 'w', 'wekan.fi', 'hall-of-fame', 'index.html');

// Files that mention a vulnerability name for bookkeeping rather than testing
// it. They must not be accepted as coverage, or this guard would pass itself.
const NOT_COVERAGE = new Set([
  'securityRegressionCoverage.test.cjs',   // this file
  'testsAreRegistered.test.cjs',           // checks registration, not behaviour
  // Names every vulnerability that has NO Admin Panel -> Problems key yet, which
  // is the opposite of testing it. Counting those as guarded would mark 35
  // untested vulnerabilities as covered, which is worse than the gap it tracks.
  'hallOfFameProblemsCoverage.test.cjs',
  'index.js',
  'index.test.js',
]);

// ─────────────────────────────────────────────────────────────────────────────
// GUARDED: vulnerability -> the suite(s) that name it.
// ─────────────────────────────────────────────────────────────────────────────
const GUARDED = {
  assignedrenamebleed: ['tests/currentBoardPermissions.test.cjs'],
  commentaccessbleed: ['tests/currentBoardPermissions.test.cjs'],
  rulevisibilitybleed: ['tests/rulesBleed.test.cjs'],
  listrestorebleed: ['tests/currentBoardPermissions.test.cjs'],
  listeditbleed: ['tests/listPermissions.test.cjs'],
  assigneddeletebleed: ['tests/boardAccessSecurity.test.cjs'],
  boardstylebleed: ['tests/boardAccessSecurity.test.cjs'],
  groupgrantbleed: ['tests/boardAccessSecurity.test.cjs'],
  listdestinationbleed: ['tests/boardAccessSecurity.test.cjs'],
  importavatarbleed: ['tests/importAvatarBleed.test.cjs'],
  issuelistbleed: ['tests/issueListPermission.test.cjs'],
  loginmetadatableed: ['tests/loginMetadataBleed.test.cjs'],
  markupbleed: ['tests/htmlToMarkdown.test.cjs'],
  odftextbleed: ['tests/attachmentPreviewStore.test.cjs'],
  oidcemailbleed: ['tests/oidcLoginStateIsolation.test.cjs'],
  rulelinkbleed: ['tests/repointBleed.test.cjs'],
  sharedfieldbleed: ['tests/playwright/specs/rest-custom-field-update.e2e.js'],
  cloudcustomerbleed: ['tests/cloudPanelAccess.test.cjs'],
  listlockselectionbleed: ['tests/listLockStructure.test.cjs'],
  domainproofbleed: ['tests/verifiedDomainAccess.test.cjs'],
  templatepointerbleed: ['tests/templatePointer.test.cjs'],
  listdeletebleed: ['tests/voteAndListSyncAccess.test.cjs'],
  listsyncsourcebleed: ['tests/voteAndListSyncAccess.test.cjs'],
  oidcinvitebleed: ['tests/oidcProfileMerge.test.cjs'],
  shopinsertbleed: ['tests/shop.test.cjs'],
  votescopebleed: ['tests/voteAndListSyncAccess.test.cjs'],
  adminfieldbleed: ['tests/adminFieldBoundary.test.cjs', 'tests/playwright/specs/admin-only-custom-fields.e2e.js'],
  copyidentitybleed: ['tests/cardCopyOverrides.test.cjs', 'tests/playwright/specs/card-copy-boundary.e2e.js'],
  directorygroupbleed: ['tests/ldapAuthenticationBoundary.test.cjs', 'tests/casGroupBoundary.test.cjs'],
  dependencybleed: ['tests/dependencyAccess.test.cjs', 'tests/duplicateDependencies.test.cjs'],
  exportscopebleed: ['tests/exportAccess.test.cjs'],
  historyscopebleed: ['tests/historyReadScope.test.cjs'],
  ldapbindbleed: ['tests/ldapAuthenticationBoundary.test.cjs'],
  peoplebleed: ['tests/selectorGuard.test.cjs'],
  samlreturnbleed: ['tests/samlCredentials.test.cjs'],
  samlbrowserbleed: ['tests/samlCredentials.test.cjs'],
  samlreplaybleed: ['tests/samlReplayBoundary.test.cjs'],

  inactivebleed: ['tests/inactiveAccountSecurity.test.cjs'],
  authtracebleed: ['tests/loginProviderSecurity.test.cjs'],
  assignedbleed: ['tests/assignedbleed.test.cjs'],
  authorbleed: ['tests/restApiIdorBatch.test.cjs'],
  avatarbleed: ['tests/webhookBleed.test.cjs'],
  // 2026-10-27 Hall of Fame regression audit: each sub-finding has a suite.
  authbleed: ['tests/authBleedServiceConfiguration.test.cjs', 'tests/authBleedCopyMethods.test.cjs'],
  floppybleed: ['tests/floppyBleed.test.cjs'],
  snowbleed: ['tests/attachmentMigrationBleed.test.cjs', 'tests/boardTitleRestBleed.test.cjs',
    'tests/cardPubSubBleed.test.cjs', 'tests/checklistRestBleed.test.cjs', 'tests/fixDuplicateBleed.test.cjs',
    'tests/ldapSyncNow.test.cjs', 'tests/linkedBoardActivitiesBleed.test.cjs', 'tests/listWipBleed.test.cjs',
    'tests/moveStorageBleed.test.cjs', 'tests/orgsTeamsBleed.test.cjs',
    'tests/positionHistoryLegacyBleed.test.cjs', 'tests/rulesBleed.test.cjs'],
  avatarmimebleed: ['tests/avatarLegacyAttachSwimlaneBleed.test.cjs'],
  boardbleed: ['tests/crossBoardParentCardLeak.test.cjs'],
  calendarbleed: ['tests/calendarbleed.test.cjs'],
  casaccountmergebleed: ['tests/canaryCoverage.test.cjs'],
  casracebleed: ['tests/securityMeifukun.test.cjs'],
  oidcracebleed: ['tests/oidcLoginStateIsolation.test.cjs', 'tests/securityMeifukun.test.cjs'],
  checklistbleed: ['server/lib/tests/checklistbleed.security.tests.js'],
  checklistwritebleed: ['tests/restSecurityAdvisories.test.cjs'],
  claimbleed: ['tests/securityAdvisories20260826.test.cjs'],
  clonebleed: ['server/lib/tests/clonebleed.security.tests.js'],
  commentbleed: ['tests/restCommentDeleteAcl.test.cjs'],
  commentboundarybleed: ['tests/commentCardBoundary.test.cjs'],
  commentwritebleed: ['tests/restSecurityAdvisories.test.cjs'],
  cookietokenbleed: ['tests/httpOnlySessionCookie.test.cjs'],
  crashbleed: ['tests/exportTokenGuard.test.cjs'],
  crossboardexportbleed: ['tests/crossBoardExportBleed.test.cjs', 'tests/playwright/specs/security-cross-board-export.e2e.js'],
  dnsbleed: ['server/lib/tests/dnsbleed.security.tests.js'],
  errorbleed: ['tests/restSecurityAdvisories.test.cjs'],
  exportbleed: ['tests/exportHTMLXss.test.cjs'],
  followbleed: ['tests/followbleed.test.cjs'],
  guestbleed: ['tests/restApiIdorBatch.test.cjs'],
  hashbleed: ['tests/restApiIdorBatch.test.cjs'],
  hostnamebleed: ['tests/hostnameBleed.test.cjs'],
  identitybleed: ['tests/noIdentityReplacement.test.cjs'],
  importbleed: [
    'tests/importBleed.test.cjs',
    'tests/playwright/specs/42-import-bleed.e2e.js',
  ],
  invitationboardbleed: ['tests/invitationBoardPermission.test.cjs'],
  inviteprofilebleed: ['tests/invitationProfileGuard.test.cjs'],
  // Moved up from RECORDED: the guard is repo-wide rather than per-site - every
  // place that folds random bytes onto an alphabet has to reject the bytes that
  // would bias it, and every file that makes a secret has to use a cryptographic
  // source. That is what RandomBleed (CWE-1204) was.
  randombleed: ['tests/fixedVulnerabilityClasses.test.cjs'],
  impersonatebleed: ['tests/securityMeifukun.test.cjs'],
  integrationbleed: ['server/lib/tests/dnsbleed.security.tests.js'],
  invitebleed: ['tests/securityMeifukun.test.cjs'],
  jambleed: ['tests/lockoutPerSourceAddress.test.cjs'],
  livebleed: ['tests/followbleed.test.cjs', 'tests/securityMeifukun.test.cjs'],
  linkedwritebleed: ['tests/linkedWritePolicy.test.cjs'],
  legacyattachbleed: ['tests/avatarLegacyAttachSwimlaneBleed.test.cjs'],
  lockoutbleed: [
    'tests/loginFailureDecision.test.cjs',
    'tests/loginTimingDefense.test.cjs',
    'tests/loginAttemptThrottle.test.cjs',
    'tests/loginBruteForceEnumerationWiring.test.cjs',
  ],
  metricsbleed: ['tests/securityMeifukun.test.cjs'],
  mailtitlebleed: ['tests/notificationEmailHtmlSafety.test.cjs'],
  manageboardbleed: ['tests/restBoardManagementAcl.test.cjs'],
  membershipbleed: ['tests/securityAdvisories20260826.test.cjs'],
  mimebleed: ['server/lib/tests/fileValidationBypass.security.tests.js'],
  mimestoragebleed: ['server/lib/tests/fileValidationBypass.security.tests.js'],
  miniprofilebleed: ['tests/securityAdvisories20260825.test.cjs'],
  oidcbleed: ['tests/oidcBleed.test.cjs'],
  mutationbleed: ['tests/boardMutationGuard.test.cjs'],
  parentbleed: ['tests/crossBoardParentCardLeak.test.cjs'],
  ownerbleed: ['tests/restSecurityAdvisories.test.cjs'],
  passbleed: ['tests/exportExcelCardContainment.test.cjs'],
  pathbleed: ['tests/avatarVersionPathTraversal.test.cjs'],
  filepathbleed: ['tests/canaryCoverage.test.cjs'],
  patternbleed: ['tests/noIdentityReplacement.test.cjs'],
  proxybleed: ['server/lib/tests/proxybleed.security.tests.js'],
  positionhistorybleed: ['tests/securityAdvisories20260825.test.cjs'],
  purgebleed: ['tests/restApiIdorBatch.test.cjs'],
  redirectbleed: ['tests/securityLog.test.cjs', 'tests/securityMeifukun.test.cjs'],
  resetbleed: ['tests/securityAdvisories20260826.test.cjs'],
  revokebleed: ['tests/boardShareRevokeBypass.test.cjs'],
  routebleed: [
    'tests/boardExportScope.test.cjs',
    'tests/noIncompleteRegExpEscaping.test.cjs',
  ],
  scannerbleed: ['tests/scannerBleed.test.cjs'],
  rolebleed: ['tests/restSecurityAdvisories.test.cjs'],
  rulebleed: ['tests/ruleCrossBoardAuthorization.test.cjs'],
  rulebuttonbleed: ['tests/buttonRulePermission.test.cjs'],
  searchbleed: ['tests/globalSearchSelectorAuthorization.test.cjs'],
  sheetcolorbleed: ['tests/xlsxTabColorCssInjection.test.cjs'],
  sortbleed: ['server/lib/tests/boards.security.tests.js'],
  sourcebleed: ['tests/securityMeifukun.test.cjs'],
  sessionbleed: ['tests/searchPaginationAuthorization.test.cjs'],
  signupbleed: ['tests/restRegisterRespectsSetting.test.cjs'],
  stalebleed: ['tests/restApiIdorBatch.test.cjs'],
  subtaskexportbleed: ['tests/securityAdvisories20260825.test.cjs'],
  subtaskdepositbleed: ['tests/subtaskDepositSecurity.test.cjs'],
  swimlanebleed: ['tests/avatarLegacyAttachSwimlaneBleed.test.cjs'],
  tenantbleed: ['tests/tenantbleed.test.cjs'],
  tokenauditbleed: ['tests/restSecurityAdvisories.test.cjs'],
  transitbleed: ['tests/transitbleed.test.cjs'],
  webhookbleed: ['server/lib/tests/dnsbleed.security.tests.js'],
  usersearchbleed: ['tests/securityAdvisories20260825.test.cjs'],
  wherebleed: ['tests/selectorGuard.test.cjs'],
  visibilitybleed: ['tests/boardPrivateOnlyMethod.test.cjs'],
  zipbleed: ['tests/zipbleed.test.cjs'],
  wipebleed: ['tests/attachmentAvatarSecurityAdvisories.test.cjs'],
  uploadpathbleed: ['tests/attachmentAvatarSecurityAdvisories.test.cjs'],
  portraitbleed: ['tests/attachmentAvatarSecurityAdvisories.test.cjs'],
  relicavatarbleed: ['tests/attachmentAvatarSecurityAdvisories.test.cjs'],
  replybleed: ['tests/inboundEmailUserMatch.test.cjs', 'tests/inboundEmailReplyToken.test.cjs'],
  bouncebleed: ['tests/bounceBleed.test.cjs', 'server/lib/tests/inboundEmailRoute.tests.js'],
  cloudpanelbleed: ['tests/cloudPanelGate.test.cjs', 'tests/cloudPanelAccess.test.cjs'],
  cachebleed: ['tests/fileCacheHeaders.test.cjs', 'tests/playwright/specs/attachment-thumbnail.e2e.js'],
  syncbleed: ['tests/syncBleed.test.cjs', 'tests/playwright/specs/list-sync-source.e2e.js'],
  relaybleed: ['tests/relayBleed.test.cjs'],
  readonlybleed: ['tests/readOnlyBleed.test.cjs', 'tests/assignedbleed.test.cjs'],
  ldapbleed: ['tests/ldapRejectUnauthorizedDefault.test.cjs'],
  brutebleed: ['tests/accountLoginDelay.test.cjs'],
  repointbleed: ['tests/repointBleed.test.cjs', 'tests/playwright/specs/repoint-bleed.e2e.js'],
  prototypebleed: ['tests/prototypeBleed.test.cjs', 'tests/playwright/specs/prototype-bleed.e2e.js'],
  backgroundbleed: ['tests/backgroundBleed.test.cjs', 'tests/playwright/specs/background-bleed.e2e.js'],
  codebleed: ['tests/codeBleed.test.cjs'],
  hookbleed: ['tests/webhookPreparation.test.cjs', 'tests/playwright/specs/hook-bleed.e2e.js'],
  zipbombbleed: ['tests/zipBombBleed.test.cjs'],
  castokenbleed: ['tests/casStateBinding.test.cjs'],
  traybleed: ['tests/notificationTrayWrite.test.cjs', 'tests/playwright/specs/tray-bleed.e2e.js'],
  hookurlbleed: ['tests/webhookUrlPublication.test.cjs', 'tests/playwright/specs/hook-url-bleed.e2e.js'],
  directoryinfobleed: ['tests/settingLdapPublication.test.cjs', 'tests/playwright/specs/directory-info-bleed.e2e.js'],
  migrationbleed: ['tests/attachmentMigrationLeak.test.cjs', 'tests/playwright/specs/migration-bleed.e2e.js'],
  authmethodbleed: ['tests/userAuthMethodPublication.test.cjs', 'tests/playwright/specs/auth-method-bleed.e2e.js'],
  archivebleed: ['tests/sandstormReplaceBoard.test.cjs'],
  emailbleed: ['tests/adminMailSettings.test.cjs'],
  bflableed: ['tests/unawaitedAccessCheck.test.cjs'],
  megableed: ['tests/tenantbleed.test.cjs'],
  framebleed: ['tests/frameBleed.test.cjs', 'tests/playwright/specs/frame-bleed.e2e.js'],
  invisiblebleed: ['tests/invisibleBleed.test.cjs'],
  bypassbleed: ['tests/ruleLoopDepth.test.cjs'],
  excelbleed: ['tests/unawaitedAccessCheck.test.cjs'],

  // Guarded by ATTEMPT DETECTION rather than by a fix-regression test: a canary
  // sits where the attack is tried, and tests/canaryCoverage.test.cjs pins that
  // the canary is there, is silent, and is attributed
  // (docs/Security/Remediation/WeKan.md §12). That is weaker than a test of the
  // fix itself - it proves an attempt is SEEN, not that it still fails - so
  // these stay candidates for a real regression test. It is stronger than
  // nothing, which is what they had.
  escapebleed: ['tests/canaryCoverage.test.cjs'],
  filenamebleed: ['tests/canaryCoverage.test.cjs', 'tests/fileNameBleedRename.test.cjs'],
  inputbleed: ['tests/canaryCoverage.test.cjs'],
  spacebleed: ['tests/canaryCoverage.test.cjs'],
  // Published with their names already linked, which the Hall of Fame match
  // did not read until every name was linked (2026-10-30).
  createbleed: ['tests/createBleed.test.cjs', 'tests/playwright/specs/createbleed-board-creation-admin-only.e2e.js'],
  grouplinkbleed: ['tests/groupLinkBleed.test.cjs', 'tests/playwright/specs/group-link-bleed.e2e.js'],
  importplacementbleed: ['tests/importPlacementBleed.test.cjs', 'tests/playwright/specs/security-import-placement.e2e.js'],
  samlsubjectbleed: ['tests/samlIdentityBinding.test.cjs'],
  stampbleed: ['tests/stampBleed.test.cjs', 'tests/playwright/specs/upload-stamp-bleed.e2e.js'],
  listreactionbleed: ['tests/reactionOwnership.test.cjs', 'tests/playwright/specs/list-lock-reactions.e2e.js'],
  listlockbleed: ['tests/listPermissions.test.cjs', 'tests/playwright/specs/list-lock-checklists.e2e.js'],
  listlockattachbleed: ['tests/listLockAttachments.test.cjs', 'tests/playwright/specs/list-lock-attachments.e2e.js'],
  listlockbulkbleed: ['tests/listLockBulkBleed.test.cjs', 'tests/playwright/specs/list-lock-bulk.e2e.js'],
  listlockmovebleed: ['tests/listLockStructure.test.cjs', 'tests/playwright/specs/list-lock-move.e2e.js'],
  racebleed: ['tests/claimedCardRemoval.test.cjs', 'tests/playwright/specs/race-bleed.e2e.js'],
  unassignedarchivebleed: ['tests/assignedCardMethods.test.cjs', 'tests/playwright/specs/assigned-card-methods.e2e.js'],
  unassignedattachbleed: ['tests/unassignedAttachBleed.test.cjs', 'tests/playwright/specs/unassigned-attach-bleed.e2e.js'],
  uploadbleed: ['tests/uploadBleed.test.cjs', 'tests/playwright/specs/upload-stamp-bleed.e2e.js'],
};

// ─────────────────────────────────────────────────────────────────────────────
// RECORDED: published, fixed, and no test names it - with why.
//
// Most of these are older fixes from before WeKan tested its security fixes at
// all. They are NOT known to be unprotected; they are known to be unchecked,
// which is a different and more honest statement. Whoever writes one of these
// tests moves the entry up into GUARDED.
// ─────────────────────────────────────────────────────────────────────────────
const RECORDED = {
  adminbleed: 'privilege escalation to Admin; needs a running instance to reproduce, no source guard written',
  anchorbleed: 'GHSL-2026-035 CursorBleed; reported before the *bleed suites existed',
  duebleed: 'Due Cards showed other users\' private board cards to an Admin; needs a publication test',
  fieldbleed: 'JavaScript stored in a field ran when the page was reloaded; predates the *bleed test suites',
  reactionbleed: 'XSS in comment reactions; predates the *bleed test suites - note the reaction OWNERSHIP hole found in this round is a different bug and is guarded by tests/reactionOwnership.test.cjs',
  socialbleed: 'social media links on wekan.fi - a website fix, not a WeKan one',
  splicebleed: 'incomplete multi-character sanitization stripping markup from a shown filename; tests/fileNameDisplay.test.cjs is the likely guard but does not name it',
  tokenbleed: 'predates the *bleed test suites; the REST token paths are exercised by 23-rest-api-more.e2e.js, which does not name it',
  userbleed: 'user data published unconditionally; overlaps brutebleed',
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

const readSuite = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const namesVulnerability = (text, vulnerability) => new RegExp(
  `(?:^|[^a-z0-9])${vulnerability}(?:[^a-z0-9]|$)`,
  'i',
).test(text);

// Every suite file in the tree, by basename, with its text.
function allSuites() {
  const out = new Map();
  SUITE_DIRS.forEach(dir => {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return;
    fs.readdirSync(abs).forEach(f => {
      if (!f.endsWith('.cjs') && !f.endsWith('.js')) return;
      out.set(path.join(dir, f), fs.readFileSync(path.join(abs, f), 'utf8'));
    });
  });
  return out;
}

test('every GUARDED vulnerability has a suite that exists and names it', () => {
  Object.entries(GUARDED).forEach(([vuln, suites]) => {
    assert.ok(suites.length > 0, `${vuln} lists no suite`);
    suites.forEach(rel => {
      const abs = path.join(ROOT, rel);
      assert.ok(fs.existsSync(abs), `${vuln}: ${rel} does not exist`);
      const text = readSuite(rel);
      assert.ok(
        namesVulnerability(text, vuln),
        `${rel} must NAME ${vuln} - a test that does not say which published ` +
        `vulnerability it guards cannot be checked against the published list`,
      );
    });
  });
});

test('no vulnerability is both guarded and recorded as a gap', () => {
  const both = Object.keys(GUARDED).filter(v => v in RECORDED);
  assert.deepStrictEqual(both, [], 'a vulnerability is either tested or it is not');
});

test('every recorded gap says WHY, in a sentence', () => {
  Object.entries(RECORDED).forEach(([vuln, reason]) => {
    assert.strictEqual(typeof reason, 'string', `${vuln} needs a reason`);
    assert.ok(reason.length >= 25,
      `${vuln}: "${reason}" is too short to be a reason somebody can act on`);
  });
});

test('a recorded gap is not silently guarded after all', () => {
  // If a suite starts naming a vulnerability that is listed as a gap, the entry
  // belongs in GUARDED - and leaving it in RECORDED would understate coverage.
  const suites = allSuites();
  const wrong = [];
  Object.keys(RECORDED).forEach(vuln => {
    suites.forEach((text, rel) => {
      if (NOT_COVERAGE.has(path.basename(rel))) return;
      if (namesVulnerability(text, vuln)) wrong.push(`${vuln} is named by ${rel}`);
    });
  });
  assert.deepStrictEqual(wrong, [],
    'these are tested after all - move them from RECORDED to GUARDED');
});

test('the gap list may not grow', () => {
  // Publishing a vulnerability with neither a test nor a note must fail here.
  // Lower this number when a gap is closed; raising it is the thing this guard
  // exists to make deliberate.
  // 25 -> 24: randombleed moved to GUARDED when the repo-wide class guard
  // (tests/fixedVulnerabilityClasses.test.cjs) started holding the rejection
  // sampling that CWE-1204 was about, everywhere rather than in one file.
  // 24 -> 23: ScannerBleed now exercises shell quoting and requires the
  // attributable refusal to reach Problems -> Security.
  // 23 -> 22: EmailBleed was taken for a stale alias. It IS published - the
  // index spelled it "Emailbleed", which this case-sensitive match skipped - and
  // it is guarded above by tests/adminMailSettings.test.cjs (2026-10-02).
  // 22 -> 20: BFLABleed and ExcelBleed, both un-awaited async access checks,
  // are held tree-wide by tests/unawaitedAccessCheck.test.cjs (2026-10-02).
  // 20 -> 19: MegaBleed - its Translation collection sibling is held by
  // tests/tenantbleed.test.cjs (2026-10-02).
  // 19 -> 18: FrameBleed - restored after its 2022 regression, and tested.
  // 18 -> 17: InvisibleBleed - only its first comment was made visible; fixed and tested.
  // 17 -> 16: BypassBleed - its rule-loop DoS part was still open; fixed and tested.
  // 16 -> 15: ReadOnlyBleed - tests/readOnlyBleed.test.cjs pins the six
  // handlers and every mutating REST route tree-wide (2026-10-02).
  // 15 -> 13: LDAPBleed - the Docker image and snap had set certificate
  // validation off again; restored and held by
  // tests/ldapRejectUnauthorizedDefault.test.cjs. BruteBleed - its brute-force
  // login protection is held by tests/accountLoginDelay.test.cjs (2026-10-02).
  // 13 -> 12: AvatarBleed - execFile MIME detection, shell-safe avatar names
  // and the scanner's asyncExec are held by tests/webhookBleed.test.cjs.
  // 12 -> 9 (2026-10-27 regression audit): AuthBleed - the secret-free
  // getServiceConfiguration and the copy/move access checks; FloppyBleed - the
  // healer and bulk move keep a name inside storage; SnowBleed - a suite per
  // sub-finding. Two of them found the same mistake again and fixed it.
  assert.strictEqual(Object.keys(RECORDED).length, 9,
    'the number of published vulnerabilities with no regression test changed');
});

test('the whole published list is accounted for', () => {
  const total = Object.keys(GUARDED).length + Object.keys(RECORDED).length;
  // https://wekan.fi/hall-of-fame/ - one directory per vulnerability. Raise this
  // when a new one is published, and put it in GUARDED or RECORDED at the same
  // time; the two assertions together are what make "every published
  // vulnerability is accounted for" a fact rather than a hope.
  // 120 -> 122: CacheBleed and SyncBleed (2026-10-02), both guarded.
  // 122 -> 123: RelayBleed (2026-10-02), guarded.
  // 123 -> 124: EmailBleed, published since 2021 but missed by a case-sensitive
  // match of its "Emailbleed" spelling; guarded.
  // 124 -> 137: thirteen newly published 2026-10-02 names, all guarded.
  // 137 -> 141: ImportPlacementBleed, SamlSubjectBleed, StampBleed and
  // UploadBleed, published with linked names the match below did not read
  // until every Hall of Fame name became a link (2026-10-30); all guarded.
  // 141 -> 143: CrossBoardExportBleed (2026-11-01) and UnassignedAttachBleed
  // (GHSA-w26g-rc43-q6cm, 2026-11-01), both guarded.
  // 143 -> 144: GroupLinkBleed (GHSA-v544-rmr5-38gx, 2026-11-06), guarded.
  // 144 -> 145: CreateBleed (GHSA-qcfm-2g4w-wqcc, 2026-11-07), guarded. It went
  // unnoticed until the companion checkout moved to .tools/w/wekan.fi and this
  // file looked there: at the old path the comparison was skipped.
  // 145 -> 146: UnassignedArchiveBleed (GHSA-6xqf-jh8x-4wxc, 2026-11-08), guarded.
  // 146 -> 147: ListLockBleed (GHSA-4734-8vrg-8j3w, 2026-11-09), guarded.
  // 147 -> 148: ListLockAttachBleed (by email, GHSA awaited, 2026-11-11), guarded.
  // 149 -> 150: ListLockBulkBleed (GHSA-83w9-74mx-7v83, 2026-11-18), guarded.
  // 150 -> 151: BounceBleed (GHSA-7w85-38ph-c96v, 2026-11-22), guarded.
  // 151 -> 152: CloudPanelBleed (found by xet7, 2026-11-22), guarded.
  // 152 -> 153: ListLockMoveBleed (GHSA-394w-8q99-q4qx, 2026-11-22), guarded.
  // 153 -> 154: OidcRaceBleed (GHSA-6944-p22h-3qpx, published 2026-11-20, its
  // row added 2026-11-23; fixed in v9.97 by #4897), guarded.
  // 154 -> 155: ListReactionBleed (GHSA-vcr5-cx5m-rwr9), guarded.
  // 155 -> 156: SamlBrowserBleed (GHSA-p9wj-h32w-7qv9), guarded.
  // 156 -> 162: the six advisories in v13.59 and v13.60, all guarded.
  // 162 -> 163: ListDeleteBleed (GHSA-jw3p-pffx-r44m).
  // 163 -> 165: DomainProofBleed and TemplatePointerBleed.
  // 165 -> 166: DependencyBleed (GHSA awaited), guarded.
  // 166 -> 168: PeopleBleed and SamlReturnBleed.
  // 168 -> 185: December's board, import, profile and automation fixes.
  assert.strictEqual(total, 185, 'the Hall of Fame and this list disagree on how many there are');
});

test('the companion Hall of Fame names match the inventory when available', () => {
  if (!fs.existsSync(HOF)) return;
  const html = fs.readFileSync(HOF, 'utf8');
  const published = [...new Set(
    [...html.matchAll(/<td valign="top"><b>(?:<a href="[a-z0-9]+\/">)?(\w*Bleed)(?:<\/a>)?<\/b><\/td>/gi)]
      .map(match => match[1].toLowerCase()),
  )].sort();
  const inventoried = [...Object.keys(GUARDED), ...Object.keys(RECORDED)].sort();
  assert.deepStrictEqual(inventoried, published,
    'the companion website added, removed or renamed a vulnerability');
});

test('advisories with regression tests stay guarded', () => {
  // The ones this round fixed. If any of these ever slips into RECORDED, the
  // fix has lost its test.
  ['sheetcolorbleed', 'pathbleed', 'revokebleed', 'parentbleed',
    'commentbleed', 'cloudcustomerbleed', 'listlockselectionbleed',
    'domainproofbleed', 'templatepointerbleed', 'listdeletebleed', 'listsyncsourcebleed', 'oidcinvitebleed', 'shopinsertbleed', 'votescopebleed'].forEach(v => {
    assert.ok(v in GUARDED, `${v} must stay guarded`);
  });
});

test('negative: a suite that only registers others is not counted as coverage', () => {
  // server/lib/tests/index.js names checklistbleed and proxybleed in its import
  // list. Importing a suite is not testing a vulnerability, and counting it
  // would make this guard pass on the strength of a filename.
  assert.ok(NOT_COVERAGE.has('index.js'));
  assert.ok(NOT_COVERAGE.has('testsAreRegistered.test.cjs'));
  Object.values(GUARDED).flat().forEach(rel => {
    assert.ok(!NOT_COVERAGE.has(path.basename(rel)),
      `${rel} is bookkeeping, not a regression test`);
  });
});

console.log(`\n${passed} tests passed`);
console.log(
  `\n  ${Object.keys(GUARDED).length} of ` +
  `${Object.keys(GUARDED).length + Object.keys(RECORDED).length} published ` +
  `vulnerabilities have a named regression test; ` +
  `${Object.keys(RECORDED).length} are recorded gaps.`,
);
