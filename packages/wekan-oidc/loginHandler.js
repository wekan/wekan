function groupAttributes(group, isOrg, existing) {
  const { displayName } = group;
  const attributes = [displayName, group.desc || displayName, group.shortName || displayName];
  if (isOrg) attributes.push(existing?.orgAutoAddUsersWithDomainName || '');
  attributes.push(group.website || displayName, group.isActive === true);
  return attributes;
}

// #5876: optional OAuth2/OIDC admin groups (mirrors LDAP_SYNC_ADMIN_GROUPS).
// Parse OAUTH2_ADMIN_GROUPS (comma- and/or whitespace-separated) into a list of
// trimmed, non-empty group names. Returns [] when the env var is empty/unset,
// which the callers use as the signal to leave isAdmin untouched (default off).
function getOauth2AdminGroups()
{
  // Admin Panel / People / OAuth2 override, else the environment variable
  // (server/lib/authConfig.js installs the resolver; a package cannot import it).
  const resolve = globalThis.__wekanAuthEnv;
  const adminGroups = typeof resolve === 'function'
    ? resolve('OAUTH2_ADMIN_GROUPS') : process.env.OAUTH2_ADMIN_GROUPS;
  return (adminGroups || '')
    .split(/[\s,]+/)
    .map(name => name.trim())
    .filter(name => name.length > 0);
}

// Extract a group name from a single OIDC group entry. The OIDC `groups` claim
// may arrive as an array of plain strings OR an array of objects carrying a
// displayName (see oidc_server.js), so handle both forms.
function oauth2GroupName(group)
{
  if (typeof group === 'string') return group;
  if (group && typeof group === 'object') return group.displayName || group.name || '';
  return '';
}

module.exports = {

getOauth2AdminGroups: getOauth2AdminGroups,

// #5876: returns { manage, isAdmin }. When OAUTH2_ADMIN_GROUPS is empty/unset,
// manage is false and the caller MUST NOT change the user's isAdmin (default
// off, behavior unchanged). When it is set, manage is true and isAdmin reflects
// whether the user's OIDC group names intersect the configured admin groups.
oauth2AdminStatusFromGroups: function (groups)
{
  const adminGroups = getOauth2AdminGroups();
  if (!adminGroups.length) {
    return { manage: false, isAdmin: false };
  }
  const userGroupNames = (Array.isArray(groups) ? groups : [])
    .map(oauth2GroupName)
    .filter(name => name.length > 0);
  const isAdmin = userGroupNames.some(name => adminGroups.includes(name));
  return { manage: true, isAdmin: isAdmin };
},

// Plain OIDC group names match existing teams. Only attributed groups may
// create a group, change its metadata, or manage administrator status.
addGroupsWithAttributes: async function (user, groups, manageAdmin = true) {
  if (!Array.isArray(groups)) return;
  const teamArray = [];
  const orgArray = [];
  const attributedGroups = [];
  for (const entry of groups) {
    const nameOnly = typeof entry === 'string';
    const group = nameOnly ? { displayName: entry } : entry;
    if (typeof group?.displayName !== 'string' || !group.displayName) continue;

    const isOrg = group.isOrganisation === true;
    const type = isOrg ? 'org' : 'team';
    const pending = isOrg ? orgArray : teamArray;
    if (!nameOnly) attributedGroups.push(group);
    let match = await globalThis.__wekanFindOidcGroup(isOrg, group.displayName);
    if (!match && !nameOnly && group.forceCreate === true) {
      const create = isOrg ? 'setCreateOrgFromOidc' : 'setCreateTeamFromOidc';
      await Meteor.callAsync(create, ...groupAttributes(group, isOrg));
      match = await globalThis.__wekanFindOidcGroup(isOrg, group.displayName);
    }
    if (!match) continue;
    if (user[type + 's']?.some(membership => membership[type + 'Id'] === match._id)) {
      if (!nameOnly) {
        const update = isOrg ? 'setOrgAllFieldsFromOidc' : 'setTeamAllFieldsFromOidc';
        await Meteor.callAsync(update, match, ...groupAttributes(group, isOrg, match));
      }
    } else if (!pending.some(membership => membership[type + 'Id'] === match._id)) {
      pending.push({ [type + 'Id']: match._id, [type + 'DisplayName']: group.displayName });
    }
  }

  if (manageAdmin && attributedGroups.length) {
    await Meteor.users.updateAsync({ _id: user._id }, {
      $set: { isAdmin: attributedGroups.some(group => group.isAdmin === true) },
    });
  }
  if (teamArray.length) {
    const teamsBefore = (await Meteor.users.findOneAsync(user._id, { fields: { teams: 1 } }))?.teams || [];
    await Meteor.users.updateAsync(user._id, { $addToSet: { teams: { $each: teamArray } } });
    // #4178 / #4593: match the admin path for access to a team's boards.
    if (typeof globalThis.__wekanAddUserToTeamBoards === 'function') {
      await globalThis.__wekanAddUserToTeamBoards(user._id, teamsBefore, [...teamsBefore, ...teamArray]);
    }
  }
  if (orgArray.length) {
    await Meteor.users.updateAsync(user._id, { $addToSet: { orgs: { $each: orgArray } } });
  }
  // remove temporary oidc data from user collection
  await Meteor.users.updateAsync({ _id: user._id }, { $unset:  {"services.oidc.groups": []}});

  return;
},

changeUsername: async function(user, name)
{
  // #4897: `username` was an implicit global; use a local and update via
  // Meteor.users so this no longer depends on a leaked `users` global.
  if (user.username !== name) await Meteor.users.updateAsync({ _id: user._id }, { $set:  {'username': name}});
},
changeFullname: async function(user, name)
{
  if ((user.profile || {}).fullname !== name) await Meteor.users.updateAsync({ _id: user._id }, { $set:  {'profile.fullname': name}});
},
addEmail: async function(user, email, emailVerified)
{
  // Match account creation when the configured email claim is an array.
  if (Array.isArray(email)) email = email[0];
  if (typeof email !== 'string' || !email.trim()) return;
  const address = email.trim().toLowerCase();
  const emails = [...(user.emails || [])];
  const index = emails.findIndex(entry => entry.address.toLowerCase() === address);
  const existing = emails[index];
  // Moving an address does not verify it. Keep local verification and only
  // accept the boolean claim normalized by the OIDC callback.
  const verified = existing?.verified === true || emailVerified === true;
  if (index === 0 && verified === existing.verified) return;

  if (index >= 0) emails.splice(index, 1);
  emails.unshift({ address, ...existing, verified });
  await Meteor.users.updateAsync({ _id: user._id }, { $set: { emails } });
}
}
