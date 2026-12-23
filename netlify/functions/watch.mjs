// Netlify Function: the mailbox for watching together.
import { getStore } from '@netlify/blobs';
import { handleMailbox } from '../mailbox.js';

export default request =>
  handleMailbox(request, getStore({ name: 'watch', consistency: 'strong' }));

export const config = {
  path: '/api/watch/:room/:box',
  rateLimit: {
    windowLimit: 120,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
