# Circle Technical Analysis

This document analyzes the current Orvexa Circle implementation using the repository's database migrations, backend controllers and repositories, frontend views and components, and existing tests.

The repository's Circle epic ([issue #3](https://github.com/Shubham-98k/orvexa/issues/3)) contains no approved Phase 1 or Phase 2 acceptance checklist. The phase plan in this document is therefore explicitly proposed rather than an official assignment breakdown.

## 1. Complete database schema and relationships

The canonical schema is [backend/migrations/20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql).

### Circle-specific tables

| Table | Purpose | Relationships |
|---|---|---|
| `circles` | Circle profile, visibility, join policy, status and settings | `owner_id -> users.id`; optional `group_conversation_id -> conversations.id` |
| `circle_memberships` | User membership, role, status, bans and mute state | `circle_id -> circles.id`; `user_id -> users.id`; inviter, approver and remover references users |
| `circle_invitations` | Direct invitations | Circle, inviter and invitee |
| `circle_invite_links` | Expiring shareable links | One link per Circle |
| `circle_announcements` | Circle notices | Circle and author |
| `circle_featured_content` | Featured Posts, Discussions or Knowledge | Circle plus polymorphic `content_type`/`content_id` |
| `circle_moderation_actions` | Circle moderation audit trail | Circle, actor and optional target user |

The main Circle tables begin at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L63). Membership has a unique `(circle_id, user_id)` constraint at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L92).

### Enums and states

- Circle roles: `owner`, `admin`, `moderator`, `member` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L12).
- Membership statuses: `active`, `pending`, `invited`, `rejected`, `removed`, `banned` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L13).
- Join policies: `open`, `approval_required`, `invite_only` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L9).
- Visibility: `public`, `private`, `hidden` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L10).
- Circle statuses: `active`, `restricted`, `suspended`, `archived`, `deleted` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L11).

The `circles` table stores settings such as visitor posting, visitor discussions, member invitations, moderator removal, moderator announcements and featured-content limits at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L81).

### Content relationships

- Posts: `posts.circle_id -> circles.id` with `ON DELETE SET NULL` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L181).
- Discussions: `discussions.circle_id -> circles.id` at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L226).
- Knowledge articles: `circle_id` and `origin_circle_id` both reference Circles at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L321).
- Knowledge drafts: `circle_id` and origin tracking at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L361).

The later migration [20261209000500_knowledge_draft_origin_circle.sql](backend/migrations/20261209000500_knowledge_draft_origin_circle.sql) adds explicit Knowledge draft origin tracking.

Deleting a Circle is currently implemented as archiving, so these relationships normally remain intact.

### Group chat relationships

- `conversations` supports `direct` and `circle_group` conversation types at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L19).
- A Circle group conversation references the Circle at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L452).
- `conversation_participants` stores users with access at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L469).
- A unique partial index ensures at most one group conversation per Circle at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L464).

### Reports and moderation

`reports` includes `circle_id`; reports associated with a Circle are handled by Circle staff, while platform reports have a null Circle ID at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L533).

### Schema gaps

- No database constraint guarantees exactly one active owner.
- `circles.owner_id` and the owner membership can theoretically diverge.
- No ownership-transfer history table exists.
- No additional Circle channel/conversation model exists.
- No database constraint prevents active memberships after a Circle is archived or suspended.
- Featured content is polymorphic, with no foreign-key enforcement for `content_id`.

## 2. Existing backend APIs

Routes are declared in [backend/src/routes/apiRoutes.js](backend/src/routes/apiRoutes.js#L120).

### Circle lifecycle and discovery

- `GET /circles/categories`
- `GET /circles`
- `GET /circles/joined`
- `POST /circles`
- `GET /circles/:circleId`
- `PATCH /circles/:circleId`
- `DELETE /circles/:circleId`

The list API supports category, search and joined-only filtering. Private and hidden Circles are excluded from discovery unless the viewer is the owner or an active member.

Circle creation creates:

- The Circle
- An active owner membership
- A group conversation
- Initial group-chat participants

Deletion is implemented as archiving rather than deleting records.

### Membership and invitations

- `POST /circles/:circleId/join`
- `POST /circles/:circleId/leave`
- `GET /circles/:circleId/members`
- `GET /circles/:circleId/membership-requests`
- Approve/reject membership requests
- Create, list, accept, decline and cancel invitations
- Create, revoke and redeem invite links
- `GET /circles/invitations`

The backend supports open joining, approval-required requests, invite-only Circles, direct invitations and expiring links.

### Roles and member management

- Change member role
- Remove member
- Ban/unban member
- Mute/unmute member

Authorization is implemented in [backend/src/controllers/circleController.js](backend/src/controllers/circleController.js#L694).

### Community content and management

- Circle home
- Circle Posts
- Circle Discussions
- Circle Knowledge
- Activity
- Analytics
- Announcements
- Featured content
- Reports
- Moderation actions

These endpoints are implemented in [backend/src/controllers/circleCommunityController.js](backend/src/controllers/circleCommunityController.js#L111).

### API defects and missing endpoints

- The invitation response uses `circleId` as a string and a separate `circle` object, but the frontend expects `invitation.circleId.id`.
- No ownership-transfer endpoint exists.
- No endpoint handles owner account deletion.
- No additional Circle conversation/channel endpoint exists.
- No dedicated expired invitation/request cleanup endpoint.
- Analytics are limited to basic counts.
- Circle APIs lack comprehensive automated endpoint tests.

## 3. Existing frontend pages and components

### Discovery page

[frontend/src/views/CirclesView.jsx](frontend/src/views/CirclesView.jsx#L7) includes:

- Search
- Category filtering
- Discover/Joined scope
- Circle cards
- Membership status
- Join/request/invite-only controls
- Pending invitations
- Create Circle entry point

### Circle detail page

[frontend/src/views/CircleDetailView.jsx](frontend/src/views/CircleDetailView.jsx#L19) provides:

- Circle profile/header
- Home, Posts, Discussions, Knowledge, Members, About, Activity, Moderation, Invitations, Analytics and Settings tabs
- Join/leave
- Group-chat navigation
- Invite links
- Direct invitations
- Membership requests
- Role assignment
- Remove, ban, unban, mute and unmute
- Announcements
- Featured content
- Reports and moderation
- Settings editing
- Archiving

This is currently a large monolithic component.

### Supporting components

- Circle creation: [frontend/src/components/common/CreateModal.jsx](frontend/src/components/common/CreateModal.jsx#L228)
- Circle routes: [frontend/src/App.jsx](frontend/src/App.jsx#L78)
- Knowledge Studio Circle draft creation: [frontend/src/views/KnowledgeStudioView.jsx](frontend/src/views/KnowledgeStudioView.jsx#L57)
- Circle group chat: [frontend/src/views/MessagesView.jsx](frontend/src/views/MessagesView.jsx#L16)
- Feed Circle badges: [frontend/src/components/discover/LanternFeedItem.jsx](frontend/src/components/discover/LanternFeedItem.jsx#L349)

### Frontend gaps

- Broken invitation contract
- No ownership-transfer UI
- No dedicated reusable administration components
- No private-versus-hidden explanation in the UI
- Limited report target previews
- No pagination controls for Circle tabs
- No dedicated Circle feed filter
- Moderation controls do not always match the backend settings

## 4. Membership and role permissions

### Membership lifecycle

Membership is stored in `circle_memberships` with status:

- `active`
- `pending`
- `invited`
- `rejected`
- `removed`
- `banned`

Joining behavior:

- Open: immediate active membership
- Approval-required: pending request
- Invite-only: direct joining rejected
- Banned: rejected until expiry or unban

Leaving changes membership to `removed` and removes the user from the group conversation.

### Roles

The database enum already contains:

- Owner
- Admin
- Moderator
- Member

at [20261209000000_initial_schema.sql](backend/migrations/20261209000000_initial_schema.sql#L12).

### Permission behavior

- **Owner:** full control, settings, archiving, admin assignment and ownership.
- **Admin:** member requests, invitations, member management and moderation; cannot assign another admin.
- **Moderator:** content moderation and limited member actions based on settings.
- **Member:** participate, create allowed content and use permitted invitations.

Multiple admins and moderators are supported.

### Missing role behavior

- No ownership transfer
- No automatic successor if an owner deletes their account
- No database enforcement that `owner_id` matches an active owner membership
- No formal permission-matrix test suite
- No UI for ownership transfer

## 5. Posts, Discussions and Knowledge integration

### Posts

The existing Post system supports a Circle association and Circle-only visibility. Creation authorization is in [backend/src/repositories/contentAccess.js](backend/src/repositories/contentAccess.js#L48).

### Discussions

Discussions use the same Circle association and visibility mechanism. The Create Modal sends `circleId` and `visibility: "circle"` when creating a Discussion.

### Knowledge

Knowledge drafts and articles support:

- `circle_id`
- `origin_circle_id`
- Circle-only visibility
- Publishing through Knowledge Studio

The Knowledge Studio initializes a Circle draft using `circleId` and `visibility: "circle"` at [frontend/src/views/KnowledgeStudioView.jsx](frontend/src/views/KnowledgeStudioView.jsx#L57).

### Privacy enforcement

Circle-only content is accessible only to:

- Active members
- The owner

Public content in a public Circle can be viewed publicly. Private Circle content cannot be made public through the authorization helper.

This integration already reuses the existing systems rather than creating separate content models.

## 6. Group chat and Messages integration

A Circle automatically receives a `circle_group` conversation. Joining adds the user to `conversation_participants`; leaving, removal or banning removes access.

Group-chat authorization is implemented in [backend/src/repositories/messageRepo.js](backend/src/repositories/messageRepo.js#L52):

- The Circle must exist and be active.
- The user must have active membership.
- A currently muted user cannot send messages.
- Removed and banned users cannot access the conversation.

The Messages page:

- Lists direct and Circle group conversations together
- Shows Circle names and avatars
- Displays group chat members
- Supports sending messages
- Supports member removal from the Circle
- Allows Circle moderation of messages
- Allows users to report messages
- Handles membership-removal socket events

Relevant UI behavior is in [frontend/src/views/MessagesView.jsx](frontend/src/views/MessagesView.jsx#L189).

### Missing group-chat functionality

- No additional Circle channels or conversations
- No separate group-chat settings
- No explicit chat history-retention policy
- No role-specific send restrictions beyond mute
- No complete group-chat moderation audit UI
- No conversation-specific administrative controls

## 7. Discover integration

The main feed repository joins Circle metadata for Posts, Discussions and Knowledge at [backend/src/repositories/feedRepo.js](backend/src/repositories/feedRepo.js#L14).

The feed applies `accessibleContentSql`, preventing private Circle content from appearing for non-members.

Feed cards display a Circle badge and link to the Circle page in [frontend/src/components/discover/LanternFeedItem.jsx](frontend/src/components/discover/LanternFeedItem.jsx#L349).

### Missing Discover functionality

- No Circle-only feed filter
- No filtering by joined Circles
- No Circle recommendation algorithm
- No explicit private/invite-only discovery distinction
- No Circle-specific trending ranking

## 8. Existing functionality versus missing functionality

### Already implemented

- Circle creation/editing
- Discovery and search
- Public/private/hidden visibility
- Open, approval-required and invite-only joining
- Member lists
- Invitations and invite links
- Owner/Admin/Moderator/Member roles
- Multiple admins and moderators
- Join requests
- Remove, ban, unban, mute and unmute
- Circle-specific Posts, Discussions and Knowledge
- Circle homepage and activity
- Announcements
- Featured content
- Circle group chat
- Group chat in Messages
- Circle reports and moderation
- Basic analytics
- Discover feed integration
- Circle-only privacy enforcement
- Moderation audit records
- Archiving instead of hard deletion

### Missing or incomplete

- Ownership transfer
- Owner consistency enforcement
- Working invitation UI/API contract
- Additional Circle conversations
- Complete report preview and resolution UI
- Platform escalation workflow
- Comprehensive backend tests
- Pagination in Circle tabs
- Account-deletion behavior for owners
- Expired invitation/request cleanup
- Stronger analytics
- Clear private-versus-hidden UX
- Formal role/permission matrix
- Consistent moderator-setting behavior in UI

## 9. Proposed Phase 1 and Phase 2 implementation plan

Because the assignment provides no approved phase breakdown, the following is a proposed plan.

### Proposed Phase 1: Core Circle experience

Goal: users can discover, create, join and participate in a usable Circle safely.

#### Database changes

- Add a migration enforcing exactly one active owner.
- Add ownership-transfer history or audit fields.
- Add indexes only after measuring query performance.
- Keep existing content tables rather than adding separate Circle content tables.

#### Backend changes

- Fix invitation response consistency.
- Implement transactional ownership transfer.
- Synchronize `circles.owner_id` with owner membership.
- Add tests for:
  - Create, edit and archive
  - Open/approval/invite-only joining
  - Invitations
  - Leave/remove/ban
  - Role permissions
  - Private content access
  - Group-chat membership
- Ensure Circle content APIs validate membership and visibility.

#### Frontend changes

- Fix invitation accept/decline.
- Add ownership-transfer UI.
- Improve role/member management.
- Clearly label public, private and invite-only Circles.
- Add Circle content pagination.
- Split the detail page into smaller components.
- Add Circle filtering to Discover.

#### Proposed Phase 1 acceptance criteria

- A user can create a Circle and becomes owner.
- Public Circles appear in discovery.
- Private and hidden Circles are inaccessible to non-members.
- All join policies work correctly.
- Owners can invite users and approve requests.
- Members can leave; owners cannot leave without transfer.
- All role permissions are enforced server-side.
- Circle Posts, Discussions and Knowledge work correctly.
- Circle-only content remains inaccessible to non-members.
- Active members receive group-chat access and removed users lose it.
- Primary flows have automated tests.

### Proposed Phase 2: Administration and moderation

Goal: make Circles manageable at scale with clear moderation, reporting and operational visibility.

#### Database changes

- Add ownership-transfer history if audit logs are insufficient.
- Add escalation metadata if platform review is required.
- Add an additional conversation/channel model only if approved.
- Add moderation and reporting indexes if needed.

#### Backend changes

- Complete report submission, review, dismiss, removal and escalation.
- Add consistent permission checks for every moderation action.
- Add tests for moderation of Posts, Discussions, contributions, Knowledge and messages.
- Improve analytics with joins, leaves, content growth and moderation activity.
- Add invitation/request cleanup.
- Define owner account-deletion behavior.
- Add explicit escalation rules between Circle staff and platform administrators.

#### Frontend changes

- Build dedicated moderation components.
- Add target-specific report previews.
- Add moderation history and reason display.
- Improve announcements and featured content.
- Add analytics dashboards.
- Add ownership-transfer and account-deletion workflows.
- Add additional Circle conversations only if approved.

#### Proposed Phase 2 acceptance criteria

- Moderators can resolve reports for every supported content type.
- Removal updates status, notifies the author and creates an audit record.
- Roles cannot perform unauthorized actions.
- Ownership transfer is transactional.
- Removed users lose chat access while active members retain history.
- Analytics accurately represent members, content and messages.
- Platform administrators only handle explicitly escalated reports.
- Expired invitations and requests are handled predictably.
- Moderation and role management have automated test coverage.

## Summary

The existing code already implements most of Phase 1 and the foundation of Phase 2. The highest-priority work is fixing invitation handling, implementing ownership transfer, strengthening authorization tests, and completing moderation UX rather than rebuilding the Circle system.
