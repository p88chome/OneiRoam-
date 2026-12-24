import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigin, corsHeaders } from '../supabase/functions/_shared/cors.mjs';

test('own origins are echoed back', () => {
  assert.equal(allowedOrigin('https://www.oneiroam.com'), 'https://www.oneiroam.com');
  assert.equal(allowedOrigin('https://oneiroam.com'), 'https://oneiroam.com');
  assert.equal(allowedOrigin('https://staging.oneiroam.workers.dev'), 'https://staging.oneiroam.workers.dev');
});

test('foreign or malformed origins fall back to production', () => {
  for (const o of ['https://evil.example', 'http://www.oneiroam.com', 'https://www.oneiroam.com.evil.example',
    'https://evil-oneiroam.workers.dev', 'https://www.oneiroam.com:8443', 'null', '']) {
    assert.equal(allowedOrigin(o), 'https://www.oneiroam.com', o);
  }
});

test('corsHeaders varies on Origin', () => {
  const h = corsHeaders(new Request('https://x', { headers: { Origin: 'https://evil.example' } }), 'authorization');
  assert.equal(h['Access-Control-Allow-Origin'], 'https://www.oneiroam.com');
  assert.equal(h.Vary, 'Origin');
});
