// Netlify Function: the STUN and TURN servers for watching together.
import { handleIce } from '../ice.js';

export default request => handleIce(request, process.env);

export const config = {
  path: '/api/ice',
  rateLimit: {
    windowLimit: 20,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
