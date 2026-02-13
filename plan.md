# Implementation Plan

This document contains the plan for the implementation of the co-authors and article locking user story.

## Plan

- Add a new database migration to create the `article_co_authors` pivot table and add `locked_by` / `locked_at` columns to the `article` table.
- Update the Article entity with a ManyToMany `coAuthors` relation to User, and nullable ManyToOne `lockedBy` / Property `lockedAt` fields for locking. Extend `toJSON()` to serialize co-authors and lock info.
- Add an optional `coAuthors` field (string array of emails) to `CreateArticleDto`.
- Rewrite the Article service: add `lockArticle`, `heartbeat`, `releaseLock`, `forceUnlockArticle`, and `getLockStatus` methods with 5-minute lock expiry. Update `create()` and `update()` to resolve co-author emails to User entities, enforce author/co-author permissions, and release the lock on save.
- Add five new endpoints to the Article controller: `POST :slug/lock`, `DELETE :slug/lock`, `POST :slug/heartbeat`, `POST :slug/force-unlock`, `GET :slug/lock-status`. Register auth middleware for the lock endpoints in the Article module.
- Update the User service `findAllWithPagination` to include the `email` field (hidden by default on the entity) so the frontend can populate the co-author dropdown.
- On the frontend, extend the `Article` type with `coAuthors`, `lockedBy`, `lockedAt` and update the decoder. Add `coAuthors: string[]` to `ArticleForEditor`. Add six new API functions in `conduit.ts` for users list, lock, unlock, heartbeat, force-unlock, and lock-status.
- Extend the editor Redux slice with `availableUsers`, `originalAuthor`, `isOriginalAuthor`, and co-author actions (`addCoAuthor`, `removeCoAuthor`, etc.).
- Replace the plain-text co-authors input in ArticleEditor with a searchable multi-select dropdown (`CoAuthorSelect` component) that lists all users with checkboxes and displays selected co-authors as removable chips. Add a lock status banner and force-unlock button for the original author.
- Rewrite the EditArticle page with a full lock lifecycle: acquire lock on mount, send heartbeat every 15 seconds, release lock on unmount/navigate-away. Show a lock-denied error page when the article is locked by another user. On heartbeat failure (force-unlock), display a modal popup with the current article content for local backup, then navigate to the article view page.
- Update NewArticle to load the user list for the co-author dropdown and pass `coAuthors` on create.
- Update ArticlePage to show an "Edit Article (Co-Author)" button for co-authors alongside the existing owner and non-owner action sets.

## Decisions

- Decision: Store article locks in the database (`locked_by` FK + `locked_at` datetime on the article table) with a 5-minute expiry checked at query time.
  - Alternative: Store locks in an in-memory Map on the server.
  - Alternative: Use a distributed lock store (e.g. Redis).
  - Rationale: In-memory locks do not survive server restarts and would break in a multi-instance deployment. Redis adds infrastructure complexity that is not justified for this scope. Database columns are persistent, queryable, and require no additional dependencies. The 5-minute expiry is enforced by comparing `locked_at` against the current time on every lock check, with a frontend heartbeat every 15 seconds to keep the lock alive.

- Decision: Use a polling heartbeat (every 15 seconds) from the frontend to renew locks and detect force-unlock, rather than WebSockets.
  - Alternative: Use a WebSocket/Server-Sent Events channel for real-time lock notifications.
  - Alternative: Only rely on the 5-minute timeout with no heartbeat.
  - Rationale: The codebase has no existing WebSocket infrastructure, so adding one would introduce significant complexity for a narrow use case. Relying solely on the 5-minute timeout would leave stale locks for too long when a user navigates away or loses connectivity. A 15-second polling heartbeat keeps locks fresh, detects force-unlocks within seconds, and requires only standard HTTP requests through the existing API layer.

- Decision: Use a ManyToMany pivot table (`article_co_authors`) for co-authors, with the Article entity as the owning side.
  - Alternative: Store co-author emails as a JSON/comma-separated column on the article table.
  - Alternative: Define the inverse side on the User entity.
  - Rationale: A pivot table preserves referential integrity and allows efficient querying (e.g. "find all articles I co-author"). A serialized column would prevent joins and foreign key enforcement. Defining only the owning side on Article avoids polluting the User entity with an extra collection and keeps the relationship scoped to the article domain.

## Notes

- "Online" is defined as the user having the edit page open (the app is actively sending heartbeats). This satisfies the scope note that allows defining "online" based on having the app open.
- The `GET :slug/lock-status` endpoint is intentionally unauthenticated so the frontend can check lock state before attempting to acquire.
- Only the original author can modify the co-author list (during create or update). Co-authors can edit article content (title, description, body, tags) but not change who the co-authors are.
- The lock is released in three ways: (1) the user saves the article (backend clears lock in the `update` method), (2) the user navigates away (frontend `useEffect` cleanup calls `DELETE :slug/lock`), or (3) the lock expires after 5 minutes of no heartbeat.
- For the Optional Story, force-unlock notification is delivered via the displaced co-author's next heartbeat returning a 409 with `forcedUnlock: true`. The frontend then shows a modal with the current editor content and a "Copy to Clipboard" button before redirecting to the article view page.
- The `DB_HOST` environment variable was added to `mikro-orm.config.ts` (defaulting to `'db'`) so the backend can connect to localhost during local development while still working inside the DevContainer.
