
## Browser security regression tests

After preparing the isolated orvexa_auth_staging_test database above, run `npm run test:xss` in frontend with both packages installed, Google Chrome available and port 15173 free. This builds into a temporary directory, starts a loopback API and preview server, and writes test content only to the isolated database. It checks saved profile names, posts, comments and knowledge paragraphs before and after reload with CSP enforced and bypassed. It also checks inline script blocking and Google redirect rejection.

The build emits a Cloudflare Workers Static Assets `_headers` file with the API and WebSocket origins for that build. The HTML meta policy remains available in local preview. After a reviewed staging deployment, verify the document response headers on the login page and a deep link, then test Google sign-in, private images and live chat in a browser with normal cookie settings.
