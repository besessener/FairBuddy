// CloudFront does not call this for a page that is missing: that one has only the headers that AWS adds.
function handler(event) {
  const headers = event.response.headers;
  headers["content-security-policy"] = { value: "frame-ancestors 'none'" };
  headers["cross-origin-opener-policy"] = { value: "same-origin" };
  headers["permissions-policy"] = { value: "camera=(), geolocation=(), microphone=()" };
  headers["x-frame-options"] = { value: "DENY" };
  return event.response;
}
