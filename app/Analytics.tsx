const INIT = `window.plausible=window.plausible||function(){(plausible.q=plausible.q||[]).push(arguments)},plausible.init=plausible.init||function(i){plausible.o=i||{}};
plausible.init({ endpoint: "/p/api/event" })`;

/**
 * Plausible page views; the reverse proxy forwards both /p/ paths to Plausible. Not for pages whose URL carries a
 * secret, such as the OAuth consent page.
 */
export default function Analytics() {
  const script = process.env.PLAUSIBLE_SCRIPT;
  if (!script) return null;
  return (
    <>
      <script async src={`/p/js/${script}.js`} />
      <script dangerouslySetInnerHTML={{ __html: INIT }} />
    </>
  );
}
