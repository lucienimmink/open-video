import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withStereo } from '../../src/lib/peer.js';

test('asks for stereo sound, for Opus only', () => {
  const sdp = [
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1',
    'a=fmtp:96 apt=97',
    '',
  ].join('\r\n');
  assert.equal(
    withStereo(sdp),
    sdp.replace('fec=1', 'fec=1;stereo=1;maxaveragebitrate=192000'),
  );
  assert.equal(withStereo('v=0\r\n'), 'v=0\r\n');
});
