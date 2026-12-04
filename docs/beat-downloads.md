# Beat download checkout

This branch adds the account-linked Stitch sandbox flow. Keep the existing Stitch review checkout available until the new path passes its own end-to-end test.

1. Apply `supabase/beat-downloads.sql` once. Confirm both Storage buckets are private and have no broad anonymous or authenticated read policies. Upload a harmless test ZIP containing sample audio and a sample licence into `beat-test-downloads`. Register the file in `beat_download_products` with the selected beat slug, the licence code (`mp3`, `wav` or `trackout`), `test_mode = true` and exact object path.
2. Deploy `supabase/functions/beat-downloads/index.ts` as a separate function. Configure legacy JWT verification for this function only so webhook requests can reach its signature check. Customer requests are authenticated using their account token inside the function.
3. Register the function URL with `/webhook` appended in Stitch test developer settings. Save the returned signing secret as `STITCH_BEAT_WEBHOOK_SECRET` in Supabase. Use the existing Stitch test client secrets and review code. Register `https://thinkinsounds.co.za/account.html` as a Stitch redirect URL.
4. Publish the candidate front-end files and open `https://thinkinsounds.co.za/beats.html?checkout=downloads#sandbox-checkout`. Sign in with a test customer account, go back to the checkout URL, choose the seeded beat and licence, and complete a sandbox payment. Confirm the account initially shows pending and that the download becomes available after the signed webhook arrives. Confirm a different customer cannot list the order or mint a download link for it. Confirm test orders only download sample files.

The test checkout always records test orders and only a signed test webhook can mark those orders paid. Real audio and licences must be packaged into the production private bucket, and production checkout and webhook configuration must be enabled separately after Stitch approves live access.
