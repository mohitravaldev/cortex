# QA Test Cases — Cortex

Manual end-to-end test cases covering the full stack (backend + mobile).

---

## TC-01 — Register and receive JWT tokens

**Preconditions:** Backend running. No existing account for the test email.

**Steps:**
1. Open the mobile app. The Login screen is shown.
2. Tap **Register**. Fill in a valid email and password (≥ 8 chars).
3. Tap **Create Account**.

**Expected:**
- App navigates to the Notes list screen.
- A valid `accessToken` and `refreshToken` are stored in `flutter_secure_storage`.
- Backend returns `201 Created` with `{ accessToken, refreshToken, user }`.

---

## TC-02 — Login with valid credentials

**Preconditions:** Account exists from TC-01.

**Steps:**
1. Force-quit and relaunch the app (or tap Log Out).
2. Enter the same email and password on the Login screen.
3. Tap **Sign In**.

**Expected:**
- App navigates to the Notes list.
- Stored tokens are refreshed.

---

## TC-03 — Expired access token triggers silent refresh

**Preconditions:** Logged in. Manually expire the `accessToken` (set `JWT_EXPIRES_IN=5s` and wait).

**Steps:**
1. Wait for the access token to expire.
2. Trigger any API call (e.g., pull to refresh Notes).

**Expected:**
- The Dio interceptor calls `POST /api/v1/auth/refresh` with the stored `refreshToken`.
- The original request retries with the new token.
- The user sees no error; Notes list refreshes normally.

---

## TC-04 — Create a note offline and sync when back online

**Preconditions:** Logged in. Enable airplane mode on the device.

**Steps:**
1. Tap the **+** FAB on the Notes list.
2. Enter title "Offline Note" and body text.
3. Tap **Save**. Observe the Notes list.
4. Re-enable network connectivity.
5. Observe the Sync Status widget in the Notes list header.

**Expected:**
- After save (offline): the note appears in the list immediately with a `local_<ts>` id (optimistic insert from Drift).
- After reconnect + sync: `SyncStatusWidget` shows "Syncing…" then "Synced just now".
- The temp `local_*` id is replaced by the server-assigned UUID.
- `db.getUnsyncedNotes()` returns 0 rows after a successful sync.

---

## TC-05 — Upload a PDF POS record and trigger ingestion

**Preconditions:** Logged in. Backend worker and MinIO running.

**Steps:**
1. Navigate to **POS Upload** via the toolbar icon.
2. Tap **Choose File** and pick a small PDF.
3. Tap **Upload**.

**Expected:**
- Upload progress is shown while the file uploads to MinIO.
- Success toast/snackbar is displayed on completion.
- A BullMQ job is enqueued in the `ingestion` queue (visible in Bull Board or Redis CLI).
- Within a few seconds, the worker logs show chunk extraction and embedding calls.
- Rows appear in the `Vector` table for the uploaded `pos_record` object.

---

## TC-06 — AI query returns answer with citations

**Preconditions:** TC-05 completed (vectors exist for the uploaded POS record).

**Steps:**
1. Navigate to **Chat**.
2. Type a question that references data in the uploaded document (e.g., "What was the total sales?").
3. Tap **Send**.

**Expected:**
- A loading bubble appears while the API is called.
- The assistant reply contains a factual answer derived from the document (not a hallucination).
- Below the reply, a collapsible **Sources** section shows at least one citation with `objectType`, `objectId`, `chunkIndex`, and a `score > 0`.
- No `<script>` or unescaped HTML appears in the answer text.

---

## TC-07 — AI query returns "I don't know" when no context exists

**Preconditions:** Logged in. No documents have been ingested.

**Steps:**
1. Navigate to **Chat**.
2. Ask "What was Q3 revenue?"

**Expected:**
- The assistant replies with a polite "I don't know" message (matches the prompt template).
- `sources` array is empty.
- No server error (200 OK from backend).

---

## TC-08 — Rate limit enforced on AI query endpoint

**Preconditions:** `RATE_LIMIT_MAX=3`, `RATE_LIMIT_TTL=60` set in `.env`. Backend restarted.

**Steps:**
1. Send 4 consecutive AI queries from the mobile app within 60 seconds (e.g., by rapidly tapping **Send** with different questions).

**Expected:**
- The first 3 queries succeed with 200.
- The 4th request (and any further within the window) returns `429 Too Many Requests`.
- The app shows a user-friendly error message in the chat ("Error: …").

---

## TC-09 — Chunk preview shown in Note Editor

**Preconditions:** Logged in.

**Steps:**
1. Tap **+** FAB → Note Editor opens.
2. Paste a long text block (> 500 words) into the body field.
3. Wait ~600 ms after typing stops.

**Expected:**
- Below the body field, a line appears: e.g., `2 chunks · ~620 words — ready for AI indexing`.
- Clearing the body hides the line.
- No jank on the UI thread (chunk computation runs in a Dart isolate).

---

## TC-10 — Log out clears secure storage and redirects to Login

**Preconditions:** Logged in with notes visible.

**Steps:**
1. Tap the **Log Out** icon in the Notes list app bar.

**Expected:**
- `flutter_secure_storage` tokens are deleted.
- App navigates to the Login screen (`go_router` redirect fires).
- Tapping the back button does NOT navigate back to the Notes list.
- API calls from the logged-out state receive `401 Unauthorized`.
