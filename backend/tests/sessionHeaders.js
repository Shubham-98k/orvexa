import { issueSession } from '../src/middleware/auth.js';
import { origins } from '../src/config/cors.js';

export async function sessionHeaders(id) {
  let cookie;
  await issueSession({ cookie(name,value) { cookie = name + '=' + value; } }, id);
  return { Cookie: cookie, Origin: origins[0], 'X-Orvexa': '1' };
}
