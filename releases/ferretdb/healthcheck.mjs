const rootPath = new URL(process.env.ROOT_URL || 'http://localhost').pathname.replace(/\/+$/, '');
const address = process.env.BIND_IP || '';
const host = address === '::' ? '[::1]'
  : address.includes(':') ? `[${address}]`
  : address && address !== '0.0.0.0' ? address : '127.0.0.1';
const port = process.env.PORT || '8080';

try {
  const response = await fetch(`http://${host}:${port}${rootPath}/healthz`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(3500),
  });
  await response.body?.cancel();
  process.exitCode = response.status === 200 ? 0 : 1;
} catch {
  process.exitCode = 1;
}
