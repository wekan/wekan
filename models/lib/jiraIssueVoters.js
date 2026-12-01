// A successful response may omit voters when the credential cannot view them.
// Keep that distinct from an explicitly empty list.
export async function readJiraIssueVoters(get, apiVersion, issueIdOrKey) {
  try {
    const result = await get(`/rest/api/${apiVersion}/issue/${encodeURIComponent(issueIdOrKey)}/votes`);
    return Array.isArray(result?.voters) ? result.voters : undefined;
  } catch (error) {
    if (![403, 404].includes(error.status)) throw error;
  }
}
