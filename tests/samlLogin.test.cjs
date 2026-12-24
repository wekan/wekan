'use strict';

// Regression coverage for #708 (SAML login). Pins:
//  - the server config plumbing (SAML_* env vars -> ServiceConfiguration)
//  - that @node-saml/node-saml does the actual SAML protocol / XML-signature
//    work (this codebase must not hand-roll that - see CLAUDE.md's scope
//    discipline for this feature)
//  - the login button is gated on SAML_ENABLED via getAuthenticationsEnabled,
//    the same conditional-render pattern already used for OAuth2/LDAP/CAS
//  - the account-conflict guard (no silent takeover of a non-SAML username)

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const authentication = read('server/authentication.js');
const settings = read('server/models/settings.js');
const samlServer = read('packages/wekan-accounts-saml/saml_server.js');
const samlClient = read('packages/wekan-accounts-saml/saml_client.js');
const samlPackageJs = read('packages/wekan-accounts-saml/package.js');
const layoutsJs = read('client/components/main/layouts.js');
const layoutsJade = read('client/components/main/layouts.jade');
const packagesFile = read('.meteor/packages');
const dockerCompose = read('docker-compose.yml');
const pkgJson = JSON.parse(read('package.json'));
const enI18n = JSON.parse(read('imports/i18n/data/en.i18n.json'));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok -', name);
}

test('SAML uses the shared environment/Admin Panel resolver and awaited runtime configuration', () => {
  const runtime = read('server/saml.js');
  const { resolveSamlConfig, SAML_FIELDS } = require('../models/lib/samlConfig');
  assert.strictEqual(resolveSamlConfig({}, { SAML_ENABLED: 'true' }).config.enabled, true);
  assert.strictEqual(resolveSamlConfig({ enabled: false }, { SAML_ENABLED: 'true' }).config.enabled, false);
  assert.match(runtime, /await ServiceConfiguration.configurations.upsertAsync/);
  assert.match(runtime, /await ServiceConfiguration.configurations.removeAsync/);
  assert.match(settings, /saml: await isSamlEnabled\(\)/);
  for (const field of SAML_FIELDS) assert.ok(dockerCompose.includes(`${field.envVar}=`));
});

test('the SAML package depends on the verified-MIT @node-saml/node-saml library, not a hand-rolled implementation', () => {
  // The Meteor package's own copy is the one saml_server.js loads, so it and
  // the app's declaration must name the same version. A bump of the app's
  // alone - Dependabot's 5.1.0 -> 5.2.0 - left logins verified by 5.1.0.
  const pinned = (samlPackageJs.match(/'@node-saml\/node-saml':\s*'([\d.]+)'/) || [])[1];
  assert.ok(pinned, 'the package pins an exact version');
  assert.strictEqual(pkgJson.dependencies['@node-saml/node-saml'].replace(/^\^/, ''), pinned,
    'the package and package.json name the same @node-saml/node-saml');
  // 5.2.0: issuer, RelayState and LogoutResponse checks this login relies on.
  const [major, minor] = pinned.split('.').map(Number);
  assert.ok(major > 5 || (major === 5 && minor >= 2), `at least 5.2.0, not ${pinned}`);
});

test('the server never reimplements XML signature verification itself', () => {
  // The only place XML/signature-shaped work may appear is via the imported
  // SAML class from @node-saml/node-saml; this file must not contain its own
  // XML parsing or signature-verification logic.
  assert.match(samlServer, /const \{ SAML \} = require\('@node-saml\/node-saml'\);/);
  for (const forbidden of [/xml2js/, /xml-crypto/, /xmldom/, /createVerify\(/, /X509Certificate/]) {
    assert.doesNotMatch(samlServer, forbidden,
      `saml_server.js must not hand-roll XML/signature handling (${forbidden})`);
  }
});

test('the ACS (assertion consumer) endpoint validates the response through node-saml, keyed by a per-request credential token', () => {
  assert.match(samlServer, /validatePostResponseAsync\(body\)/);
  assert.match(samlServer, /body\.RelayState/);
  assert.match(samlServer, /credentials\.complete\(credentialToken, profile\)/);
});

test('a login attempt without a stored, validated credential is rejected', () => {
  assert.match(samlServer, /const profile = credentials\.redeem\(credentialToken, verifier, credentialSecret\);\s*if \(!profile\)/);
  assert.match(samlServer, /no matching SAML login attempt found/);
});

test('SAML still refuses silent takeover of a non-SAML username', () => {
  // The refusal conditions live in identity.js's samlLinkRefusal (one reason
  // per condition, for the server log) since the SAML linking error report;
  // the guard itself is unchanged.
  const samlIdentitySrc = fs.readFileSync(path.join(__dirname, '..', 'packages/wekan-accounts-saml/identity.js'), 'utf8');
  assert.match(samlIdentitySrc, /if \(user\.authenticationMethod === 'saml' \|\| user\.services\?\.saml\)/);
  assert.match(samlServer, /const refusal = samlLinkRefusal\(\{ user, email, profile, mergeAllowed \}\);\s*if \(refusal\) \{/);
  assert.match(samlServer, /const mergeAllowed = config\?\.mergeExistingUsers === true/);
  assert.match(samlServer, /throw new Meteor\.Error\(\s*\n?\s*'saml-account-conflict'/);
  assert.match(samlIdentitySrc, /const GENERIC_CONFLICT = 'SAML identity does not match this account\. Contact your administrator\.'/);
});

test('Meteor.loginWithSaml opens the authorize popup and exchanges a credential token', () => {
  assert.match(samlClient, /Meteor\.loginWithSaml = function/);
  assert.match(samlClient, /\/_saml\/authorize\?provider=/);
  assert.match(samlClient, /Accounts\.callLoginMethod\(\{\s*\n\s*methodArguments: \[\{ saml: \{ credentialToken: credentialToken, verifier: verifier, credentialSecret: credentialSecret \} \}\]/);
});

test('the login button only renders visibly when SAML is enabled (same conditional-render pattern as OAuth2)', () => {
  // Button starts hidden in markup...
  assert.match(layoutsJade, /button#at-saml\.primary\.hide\(type="button"\)/);
  // ...and only the getAuthenticationsEnabled('saml') branch removes .hide,
  // mirroring the existing oauth2 gate (`.indexOf('oauth2') !== -1`) already
  // used for `.at-oauth`.
  assert.match(layoutsJs, /enabledAuthenticationMethods\.indexOf\('saml'\) !== -1/);
  assert.match(layoutsJs, /\$\('#at-saml'\)\.removeClass\('hide'\)/);
});

test('clicking the SAML button calls Meteor.loginWithSaml with the configured provider', () => {
  assert.match(layoutsJs, /'click #at-saml'\(event\)/);
  assert.match(layoutsJs, /Meteor\.loginWithSaml\(\{ provider \}/);
});

test('the wekan-accounts-saml package is registered in .meteor/packages', () => {
  assert.match(packagesFile, /^wekan-accounts-saml$/m);
});

test('en.i18n.json has the samlSignIn login-button string used by the jade template', () => {
  assert.strictEqual(enI18n.samlSignIn, 'Sign In with SAML');
  assert.match(layoutsJade, /\{\{_ 'samlSignIn'\}\}/);
});

console.log(`\nsamlLogin: ${passed} tests passed`);
