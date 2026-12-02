'use strict';

async function writeWithRevision(request, method, url, options, resource = url) {
  const response = await request.get(resource, { headers: options.headers });
  const revision = response.headers().etag;
  const headers = revision ? { ...options.headers, 'If-Match': revision } : options.headers;
  return request.fetch(url, { ...options, method, headers });
}

function putWithRevision(request, url, options, resource) {
  return writeWithRevision(request, 'PUT', url, options, resource);
}

module.exports = { writeWithRevision, putWithRevision };
