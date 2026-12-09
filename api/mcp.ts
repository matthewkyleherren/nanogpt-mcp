import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from '../src/index.js';
import { loadConfig, runWithApiKey } from '../src/config.js';

// Remote (Streamable HTTP) entry point for Vercel, bring-your-own-key:
// clients pass their own NanoGPT API key as `Authorization: Bearer <key>`
// (or `x-api-key: <key>`). No key is stored on the server, and each
// request spends from that client's own NanoGPT balance.
export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    res.status(200).json({ name: 'nanogpt-mcp', transport: 'streamable-http', auth: 'bring-your-own NanoGPT API key (Authorization: Bearer <key>)', status: 'ok' });
    return;
  }
  const auth = req.headers.authorization as string | undefined;
  const clientKey = (auth?.startsWith('Bearer ') ? auth.slice(7) : undefined) || (req.headers['x-api-key'] as string | undefined);
  if (!clientKey) {
    res.status(401).json({ error: 'Pass your NanoGPT API key as Authorization: Bearer <key>' });
    return;
  }
  loadConfig(clientKey);
  await runWithApiKey(clientKey, async () => {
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
