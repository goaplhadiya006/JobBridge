# Smart Job Alerts deployment

Smart Job Alerts use MongoDB-backed alert cursors and delivery records. The API does not start a process-local timer for these alerts, so multiple API instances do not run independent full-catalog scans.

## Required deployment setup

1. Set `JOB_ALERTS_CRON_SECRET` in the backend environment to a random secret of at least 32 characters. Keep it private and do not expose it in the frontend.
2. Configure the hosting provider's scheduled job/cron service to send `POST https://<api-host>/api/internal/job-alerts/dispatch` every five minutes with `Authorization: Bearer <JOB_ALERTS_CRON_SECRET>`.
3. Keep MongoDB available to the API and ensure normal Mongoose index creation is enabled. Alert scanning uses the published-job cursor index; unique delivery indexes prevent duplicate alert/job/channel deliveries.
4. Configure SMTP (`SMTP_HOST` and provider credentials as required) to enable email digests. In-app alerts work without SMTP. Email delivery requires verified candidate email and both account-level and alert-level email settings enabled.

The dispatch endpoint responds with counts only. It is safe to call concurrently: each alert is claimed in MongoDB with an expiring lease. Scans resume from `(publishedAt, jobId)` and inspect at most 100 new jobs per alert per call. If a batch reaches that limit, the next call continues from the last job. At most 100 alerts are dispatched per call; least-recently-dispatched alerts are selected first.

Email sends use bounded retries (1, 5, 15, 60, then 240 minutes; five attempts maximum). Database uniqueness and idempotent notification upserts prevent duplicate in-app notifications. SMTP does not offer a universal idempotency guarantee: if the provider accepts a digest and the worker crashes before recording success, a retry can send that digest again. The delivery worker avoids unlimited retries and documents this unavoidable at-least-once boundary.

Email unsubscribe links are signed with the backend `JWT_SECRET`, carried in a URL fragment so the token is not sent to API access logs, and disable email for that alert only. The candidate can explicitly re-enable it from the dashboard.

No queue or production scheduler dependency is bundled with the current project. Use the hosting provider's scheduled-job facility or an existing external cron service; do not rely on an API process remaining alive to trigger digests.
