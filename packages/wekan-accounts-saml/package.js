Package.describe({
  summary: "SAML 2.0 (SP-initiated) support for Meteor accounts",
  version: "0.1.0",
  name: "wekan-accounts-saml",
  git: "https://github.com/wekan/wekan.git",
});

Package.onUse(function(api) {
  api.versionsFrom(['2.16', '3.0']);
  api.use('ecmascript');
  api.use('webapp', 'server');
  // The client reads the published login flow (popup or redirect).
  api.use('service-configuration', ['client', 'server']);
  api.use('random', 'client');
  api.use('sha', 'client');
  api.use('accounts-base', ['client', 'server']);
  // Export Accounts (etc) to packages using this one.
  api.imply('accounts-base', ['client', 'server']);

  api.addFiles('saml_client.js', 'client');
  api.addFiles('saml_login_button.css', 'client');
  api.addFiles('saml_server.js', 'server');
});

Npm.depends({
  // The actively maintained, MIT-licensed fork that does the SAML 2.0
  // protocol work (AuthnRequest generation, response/assertion parsing,
  // XML-DSig signature verification). This package only wires that up to
  // Meteor's accounts system (login handler, HTTP endpoints, login button);
  // it does not reimplement any SAML/XML-signature handling itself. License
  // verified directly from https://github.com/node-saml/node-saml/blob/master/LICENSE
  // (MIT, (c) Henri Bergius, Michael Bosworth).
  // The SAME version as the app's package.json: this copy is the one that
  // verifies a login, so a dependency bump of the app's alone (as Dependabot
  // makes) changes nothing that runs. tests/samlLogin.test.cjs.
  '@node-saml/node-saml': '5.2.0',
  // Parses the IdP's application/x-www-form-urlencoded POST to the ACS
  // endpoint (saml_server.js's urlEncodedParser). A local Meteor package
  // resolves npm dependencies only through its own Npm.depends - it happened
  // to still find this in node_modules while some unrelated app dependency
  // pulled it in transitively, but that is not guaranteed, and stopped being
  // true the moment it wasn't: "Cannot find module '/node_modules/body-parser/index.js'"
  // at server boot.
  'body-parser': '1.20.8',
});
