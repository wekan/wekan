// An empty targetVersions array explicitly removes all assignments. A missing
// or malformed field is different from an empty array during List Sync.
function openProjectVersionLinks(workPackage) {
  const links = workPackage?._links;
  if (!links) return undefined;
  if (Object.hasOwn(links, 'targetVersions')) {
    return Array.isArray(links.targetVersions) ? links.targetVersions : undefined;
  }
  if (links.version === null || links.version?.href === null) return [];
  return links.version ? [links.version] : undefined;
}

module.exports = { openProjectVersionLinks };
