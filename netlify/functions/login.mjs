// Netlify Function: signing in to use the relay server.
import { handleLogin } from '../account.js';

export default request => handleLogin(request, process.env);

export const config = {
  path: '/api/login',
  // Few, against guessing the password.
  rateLimit: {
    windowLimit: 10,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
