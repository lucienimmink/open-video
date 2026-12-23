import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withStartBitrate, withStereo } from '../../src/lib/peer.js';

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

test('sets the start bitrate for every video codec, and nothing else', () => {
  const audio = 'm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 a=1\r\n';
  const data = 'm=application 9\r\na=mid:2\r\n';
  const sdp = `v=0\r\n${audio}m=video 9\r\na=rtpmap:96 VP8/90000\r\na=rtpmap:97 rtx/90000\r\na=fmtp:97 apt=96\r\na=rtpmap:98 VP9/90000\r\na=fmtp:98 profile-id=0\r\n${data}`;
  assert.equal(
    withStartBitrate(sdp, 4_000_000),
    `v=0\r\n${audio}m=video 9\r\na=rtpmap:96 VP8/90000\r\na=fmtp:96 x-google-start-bitrate=4000\r\na=rtpmap:97 rtx/90000\r\na=fmtp:97 apt=96\r\na=rtpmap:98 VP9/90000\r\na=fmtp:98 profile-id=0;x-google-start-bitrate=4000\r\n${data}`,
  );
});
