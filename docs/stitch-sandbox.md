# Stitch Express sandbox checkout

Use a staging deployment of the branch's `dist` directory or the existing site after explicitly deploying this branch's build. On that deployment open `beats.html?checkout=sandbox#sandbox-checkout`. Ordinary visits to the beat shop do not show the test checkout.

Deploy `supabase/functions/stitch-sandbox/index.ts` as the `stitch-sandbox` Edge Function in the project identified by `dist/account-config.js`. Turn off legacy JWT verification for this function only. The function checks the caller's origin and requires a private test access code before creating any links. Do not share the Stitch secret with reviewers.

Set these Edge Function secrets directly in Supabase:

- `STITCH_TEST_CLIENT_ID` and `STITCH_TEST_CLIENT_SECRET` from Stitch Express Developers.
- `STITCH_REVIEW_CODE` to a random access code of at least 16 characters. Provide the code to the reviewer through the Stitch review form.
- `STITCH_TEST_RETURN_URL` to the exact deployed HTTPS `beats.html` URL without a query, fragment or trailing slash. Register that exact value under Stitch Express Redirect URLs for the test client. The checkout adds the sandbox query parameter to the callback. Stitch's matching rules strip the query when looking up the registration.

On the review page, choose an available beat and lease, enter the access code, and complete a payment using Stitch's test card. Confirm the redirect returns to the sandbox section and verify the payment in Stitch. This stage does not grant licences or deliver files. Add verified fulfilment before enabling public sales.
