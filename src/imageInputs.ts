/**
 * Image inputs for the edit and image-to-image tools.
 *
 * The NanoGPT API takes input images only as base64 data URLs. An agent often
 * has an image as a public https address instead, and inlining megabytes of
 * base64 into a tool call is wasteful, so an https address is fetched here and
 * turned into a data URL before the request goes out.
 */

import { isIP } from 'node:net';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';

// The API wants 4 MB or less after encoding; base64 adds a third.
const MAX_BYTES = 3_000_000;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function invalid(message: string): McpError {
  return new McpError(ErrorCode.InvalidParams, message);
}

export async function toImageDataUrl(value: string): Promise<string> {
  if (!/^https?:\/\//i.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid('Image address is not a valid URL.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // Public https hosts only: this runs on a server, so it must not be usable to read internal addresses.
  if (url.protocol !== 'https:' || isIP(host) || host === 'localhost' || !host.includes('.') || /\.(local|internal)$/i.test(host)) {
    throw invalid('Image address must be a public https URL.');
  }

  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => {
    throw invalid(`Could not fetch the image at ${url.host}.`);
  });
  if (!response.ok) throw invalid(`Could not fetch the image at ${url.host} (HTTP ${response.status}).`);

  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!TYPES.has(type)) throw invalid(`The address at ${url.host} is not a PNG, JPEG, WebP or GIF image.`);

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw invalid(`The image at ${url.host} is larger than 3 MB; use a smaller copy.`);

  return `data:${type};base64,${bytes.toString('base64')}`;
}

/** Resolve the image fields of a tool input, leaving every other field as it is. */
export async function resolveImageInputs<T extends { imageDataUrl?: string; imageDataUrls?: string[]; maskDataUrl?: string }>(input: T): Promise<T> {
  const out = { ...input };
  if (input.imageDataUrl) out.imageDataUrl = await toImageDataUrl(input.imageDataUrl);
  if (input.imageDataUrls) out.imageDataUrls = await Promise.all(input.imageDataUrls.map(toImageDataUrl));
  if (input.maskDataUrl) out.maskDataUrl = await toImageDataUrl(input.maskDataUrl);
  return out;
}
