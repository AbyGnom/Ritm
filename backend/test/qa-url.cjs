// Standalone test runs must opt in explicitly. Never fall back to the app port.
module.exports = function qaUrl() {
  const { TEST_BASE_URL, DATABASE_URL, RITM_ALLOW_E2E } = process.env;
  const local = url => ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  const api = new URL(TEST_BASE_URL || 'about:blank');
  const db = new URL(DATABASE_URL || 'about:blank');
  if (RITM_ALLOW_E2E !== '1' || !local(api) || api.protocol !== 'http:' ||
      !api.port || api.port === '3100' || !local(db) || !/^postgres(ql)?:$/.test(db.protocol) ||
      !/^\/ritm_qa_[a-f0-9]{8}$/.test(db.pathname)) {
    throw Error('Run npm run test:isolated with a disposable local PostgreSQL cluster.');
  }
  return api.origin;
};
