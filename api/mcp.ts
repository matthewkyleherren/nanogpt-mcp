import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from '../src/index.js';
import { loadConfig } from '../src/config.js';

// Remote (Streamable HTTP) entry point for Vercel.
// Required environment variables:
//   NANOGPT_API_KEY  - NanoGPT API key the tools will spend from
//   MCP_AUTH_TOKEN   - bearer token clients must present; without it the endpoint stays closed
export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    res.status(200).json({ name: 'nanogpt-mcp', transport: 'streamable-http', status: 'ok' });
    return;
  }
  const authToken = process.env.MCP_AUTH_TOKEN;
  if (!authToken || !process.env.NANOGPT_API_KEY) {
    res.status(503).json({ error: 'Server not configured: set NANOGPT_API_KEY and MCP_AUTH_TOKEN environment variables.' });
    return;
  }
  if (req.headers.authorization !== `Bearer ${authToken}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  loadConfig();
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
