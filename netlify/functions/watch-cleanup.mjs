// Netlify scheduled function: empties abandoned mailboxes every day.
import { getStore } from '@netlify/blobs';
import { cleanMailboxes } from '../mailbox.js';

export default () => cleanMailboxes(getStore('watch'));

export const config = { schedule: '@daily' };
