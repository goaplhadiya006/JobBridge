# Company verification and suspicious listing reports

## Workflow

- A signed-in recruiter with a company profile can submit a PDF registration/business document and a note from Recruiter → Company profile.
- Requests move through `pending`, `approved`, and `rejected`; a rejected company may submit a new request. A pending or already approved company cannot submit another request.
- Admins review requests in Admin → Trust & safety. Approval sets the existing `Company.isVerified` field; public company and job responses expose only that approval flag. Rejection leaves the company unverified.
- A signed-in candidate can report a public job or company with a reason and optional details. Reports are capped at five per IP per hour, deduplicated per reporter/item with a MongoDB unique weekly key, and rejected for repeat reports to the same item within seven days.
- Admins can filter reports by status and target, add review notes, dismiss a report, or explicitly take action. Taking action blocks the reported item. Duplicate-title, shared-domain, and high-posting-volume observations are review signals only; there is no automated fraud classification.
- Verification requests and report status changes also appear in the existing append-only activity log.

## Private document handling

Verification PDFs are limited by the existing `MAX_RESUME_MB` setting, checked for a PDF signature, and stored under `UPLOAD_DIR/company-verification/<company-id>/` with server-generated names and restrictive file permissions. The database storage key is excluded from ordinary model serialization and is not part of company/public APIs. Only admins can download review documents through the authenticated `/api/admin/moderation/verifications/:id/document` route. The PDF is returned as an attachment with `Cache-Control: private, no-store`.

Production deployments must keep the configured `UPLOAD_DIR` on persistent private storage and must not expose it as a static/public directory. Back up and protect this storage under the same access controls as other sensitive identity documents. No external storage provider or document-scanning service is configured by this feature.

## Main API routes

- `GET /api/company-verification/mine` and `POST /api/company-verification/mine`: recruiter-owned request status and PDF submission.
- `GET /api/admin/moderation/verifications?status=pending|approved|rejected`, `PATCH /api/admin/moderation/verifications/:id`, and the admin-only document route above.
- `POST /api/reports`: job-seeker report with `targetType`, `targetId`, `reason`, and optional `details`.
- `GET /api/admin/moderation/reports?status=...&targetType=job|company` and `PATCH /api/admin/moderation/reports/:id`.
