# Verified learning resources

The catalogue is stored in `data/learning-resources/catalog.json`. It is intentionally empty until individual links have been checked. Do not invent URLs, copy/rehost copyrighted videos, or mark a resource verified because its title looks relevant.

## Required record fields

- `subject`, `level` (`S1`–`S6`), `topic`
- `provider`, `url`, `language`, `resource_type` (`video`, `simulation`, `article`)
- `purpose`, `source`, `reviewed_at` (ISO date), `status` (`verified`)

The server currently accepts HTTPS links only from the explicit allowlist in `mhs/services/learning_resources.py` (YouTube, PhET and Khan Academy). Expand the allowlist only after reviewing the provider and its suitability for secondary-school learners.

## Access

Signed-in learners can request `/api/study/resources` with optional `subject`, `level` and `topic` filters. The service drops any entry that fails validation; pending or unreviewed links are never returned.

## Review process

1. Confirm the resource opens and is the intended provider page.
2. Check that the material matches the subject, class and named topic.
3. Check language, age suitability, accessibility and data/bandwidth demands.
4. Record who reviewed it and the review date in the source metadata.
5. Recheck links periodically and mark broken or outdated items unavailable.

Current catalogue count: **0 verified resources**. This is reported honestly rather than filling the catalogue with unreviewed links.
