import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from '../src/index.js';
import { loadConfig, runWithApiKey } from '../src/config.js';

// Remote (Streamable HTTP) entry point for Vercel. Two ways in:
//
// 1. Private address, for clients that cannot send a key (claude.ai connectors):
//    connect to /mcp/<MCP_ACCESS_TOKEN> with no authentication. The server then
//    uses its own NANOGPT_API_KEY. Both are Vercel environment variables; the
//    token in the address is the only thing protecting the balance, so keep the
//    address private and make the token long and random.
//
// 2. Bring your own key: pass a NanoGPT API key as `Authorization: Bearer <key>`
//    (or `x-api-key: <key>`) to /api/mcp. Nothing stored on the server is used.

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function resolveKey(req: any): string | undefined {
  const auth = req.headers.authorization as string | undefined;
  const clientKey = (auth?.startsWith('Bearer ') ? auth.slice(7) : undefined) || (req.headers['x-api-key'] as string | undefined);
  if (clientKey) return clientKey;

  const expected = process.env.MCP_ACCESS_TOKEN;
  const serverKey = process.env.NANOGPT_API_KEY;
  const given = Array.isArray(req.query?.token) ? req.query.token[0] : req.query?.token;
  // A short token would be guessable: refuse to run the private address with one.
  if (expected && expected.length >= 24 && serverKey && typeof given === 'string' && sameToken(given, expected)) {
    return serverKey;
  }
  return undefined;
}

export default async function handler(req: any, res: any) {
  const apiKey = resolveKey(req);
  if (!apiKey) {
    // Same answer for a missing and a wrong token, and no OAuth challenge:
    // there is no sign-in to offer.
    res.status(404).json({ error: 'Not found' });
    return;
  }
  if (req.method !== 'POST') {
    // Stateless server: no event stream to open and no session to delete.
    res.setHeader('Allow', 'POST');
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
    return;
  }
  loadConfig(apiKey);
  await runWithApiKey(apiKey, async () => {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
}
