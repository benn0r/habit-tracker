/**
 * Plausible page views; the reverse proxy forwards both /p/ paths to Plausible. Not for pages whose URL carries a
 * secret, such as the OAuth consent page.
 */
export default function Analytics() {
  const domain = process.env.PLAUSIBLE_DOMAIN;
  if (!domain) return null;
  return <script defer data-domain={domain} data-api="/p/api/event" src="/p/js/script.js" />;
}
