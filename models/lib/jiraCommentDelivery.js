const JIRA_DELIVERY_PROPERTY = 'wekan.comment.delivery';
const deliveryIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function jiraDeliveryId(comment) {
  const properties = Array.isArray(comment?.properties) ? comment.properties : [];
  const markers = properties.filter(property => property?.key === JIRA_DELIVERY_PROPERTY);
  const id = markers[0]?.value?.id;
  return markers.length === 1 && typeof id === 'string' && deliveryIdPattern.test(id) ? id : undefined;
}

function confirmedJiraDeliveries(remote, local) {
  const byDelivery = new Map();
  for (const comment of remote || []) {
    const id = comment?.jiraDeliveryId;
    if (!id || !/^jira:[1-9]\d{0,19}$/.test(comment.externalId)) continue;
    // More than one remote match leaves the delivery unconfirmed.
    byDelivery.set(id, byDelivery.has(id) ? null : comment.externalId);
  }
  return local.flatMap(comment => {
    const remoteId = byDelivery.get(comment?.jiraCommentDeliveryId);
    return remoteId && !comment.jiraSentCommentId ? [{ comment, remoteId }] : [];
  });
}

module.exports = { JIRA_DELIVERY_PROPERTY, jiraDeliveryId, confirmedJiraDeliveries };
