import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

import { query, closePool } from '../src/db/client.js';
import { globalSearch } from '../src/controllers/searchController.js';

dotenv.config();

const createRes = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code;
        return this;
    },
    json(payload) {
        this.body = payload;
        return this;
    },
});

const callSearch = async ({ q, type, page, limit, viewerId = null }) => {
    const req = {
        query: {
            q,
            ...(type !== undefined ? { type } : {}),
            ...(page !== undefined ? { page: String(page) } : {}),
            ...(limit !== undefined ? { limit: String(limit) } : {}),
        },
        user: viewerId ? { id: viewerId } : null,
    };

    const res = createRes();

    await globalSearch(req, res, (err) => {
        throw err;
    });

    return res;
};

const assertTypedResponse = (res, page, limit) => {
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.body.items));
    assert.equal(typeof res.body.total, 'number');
    assert.equal(res.body.page, page);
    assert.equal(res.body.limit, limit);
};

const run = async () => {
    const suffix = crypto.randomBytes(5).toString('hex');
    const searchTerm = `searchtest_${suffix}`;

    const ownerUsername = `searchowner_${suffix}`;
    const viewerUsername = `searchviewer_${suffix}`;

    const secretHeadline = `privateheadline_${suffix}`;
    const secretBio = `privatebio_${suffix}`;

    let ownerId = null;
    let viewerId = null;

    const postIds = [];
    const discussionIds = [];
    const knowledgeIds = [];

    try {
        // --------------------------------------------------
        // 1. Create temporary users
        // --------------------------------------------------

        const ownerInsert = await query(
            `INSERT INTO users (
        username,
        email,
        password_hash,
        display_name,
        initials,
        avatar_color,
        headline,
        bio,
        privacy_profile_visibility
      )
      VALUES ($1, $2, 'hash', 'Search Test Owner', 'SO', 'blue', $3, $4, 'private')
      RETURNING id::text AS id`,
            [
                ownerUsername,
                `${ownerUsername}@example.com`,
                secretHeadline,
                secretBio,
            ]
        );

        ownerId = ownerInsert.rows[0].id;

        const viewerInsert = await query(
            `INSERT INTO users (
        username,
        email,
        password_hash,
        display_name,
        initials,
        avatar_color
      )
      VALUES ($1, $2, 'hash', 'Search Test Viewer', 'SV', 'green')
      RETURNING id::text AS id`,
            [
                viewerUsername,
                `${viewerUsername}@example.com`,
            ]
        );

        viewerId = viewerInsert.rows[0].id;

        await query(
            `INSERT INTO user_followers (follower_id, following_id)
       VALUES ($1, $2)`,
            [viewerId, ownerId]
        );

        // --------------------------------------------------
        // 2. Create three public posts with same search term
        // --------------------------------------------------

        for (let i = 1; i <= 3; i++) {
            const result = await query(
                `INSERT INTO posts (
          author_id,
          title,
          body,
          visibility,
          status
        )
        VALUES ($1, $2, $3, 'public', 'published')
        RETURNING id::text AS id`,
                [
                    ownerId,
                    `${searchTerm} post ${i}`,
                    `Search API pagination test ${i}`,
                ]
            );

            postIds.push(result.rows[0].id);
        }

        // One followers-only post
        const privatePost = await query(
            `INSERT INTO posts (
        author_id,
        title,
        body,
        visibility,
        status
      )
      VALUES ($1, $2, $3, 'followers', 'published')
      RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} followers post`,
                'This post is visible only to followers.',
            ]
        );

        postIds.push(privatePost.rows[0].id);

        // --------------------------------------------------
        // 3. Create discussions
        // --------------------------------------------------

        const publicDiscussion = await query(
            `INSERT INTO discussions (
        author_id,
        title,
        body,
        visibility,
        status
      )
      VALUES ($1, $2, $3, 'public', 'open')
      RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} public discussion`,
                'Public discussion search test.',
            ]
        );

        discussionIds.push(publicDiscussion.rows[0].id);

        const privateDiscussion = await query(
            `INSERT INTO discussions (
        author_id,
        title,
        body,
        visibility,
        status
      )
      VALUES ($1, $2, $3, 'followers', 'open')
      RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} followers discussion`,
                'Followers-only discussion search test.',
            ]
        );

        discussionIds.push(privateDiscussion.rows[0].id);

        // --------------------------------------------------
        // 4. Create knowledge articles
        // --------------------------------------------------

        const publicKnowledge = await query(
            `INSERT INTO knowledge_articles (
        author_id,
        title,
        summary,
        content,
        visibility,
        status
      )
      VALUES ($1, $2, $3, $4, 'public', 'published')
      RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} public knowledge`,
                'Public knowledge search test.',
                'Knowledge article content.',
            ]
        );

        knowledgeIds.push(publicKnowledge.rows[0].id);

        const privateKnowledge = await query(
            `INSERT INTO knowledge_articles (
        author_id,
        title,
        summary,
        content,
        visibility,
        status
      )
      VALUES ($1, $2, $3, $4, 'followers', 'published')
      RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} followers knowledge`,
                'Followers-only knowledge search test.',
                'Private knowledge article content.',
            ]
        );

        knowledgeIds.push(privateKnowledge.rows[0].id);

        // --------------------------------------------------
        // 5. Typed search response tests
        // --------------------------------------------------

        for (const type of ['users', 'posts', 'discussions', 'knowledge']) {
            const res = await callSearch({
                q: searchTerm,
                type,
            });

            assertTypedResponse(res, 1, 10);
        }

        console.log('✔ Typed search response tests passed.');

        // --------------------------------------------------
        // 6. Verify actual results for all four types
        // --------------------------------------------------

        const userSearch = await callSearch({
            q: ownerUsername,
            type: 'users',
        });

        assert.equal(userSearch.body.total, 1);
        assert.ok(
            userSearch.body.items.some((item) => item.id === ownerId)
        );

        // Test users search with leading @
        const atUserSearch = await callSearch({
            q: `@${ownerUsername}`,
            type: 'users',
        });

        assert.equal(atUserSearch.statusCode, 200);
        assert.equal(atUserSearch.body.total, 1);
        assert.ok(
            atUserSearch.body.items.some((item) => item.id === ownerId)
        );

        // Multiple @ without username should return 400
        const invalidAtUserSearch = await callSearch({
            q: '@@@',
            type: 'users',
        });

        assert.equal(invalidAtUserSearch.statusCode, 400);

        const postSearch = await callSearch({
            q: searchTerm,
            type: 'posts',
        });

        assert.equal(postSearch.body.total, 3);
        assert.equal(
            postSearch.body.items.some((item) => postIds.includes(item.id)),
            true
        );

        const discussionSearch = await callSearch({
            q: searchTerm,
            type: 'discussions',
        });

        assert.equal(discussionSearch.body.total, 1);
        assert.ok(
            discussionSearch.body.items.some(
                (item) => item.id === discussionIds[0]
            )
        );

        const knowledgeSearch = await callSearch({
            q: searchTerm,
            type: 'knowledge',
        });

        assert.equal(knowledgeSearch.body.total, 1);
        assert.ok(
            knowledgeSearch.body.items.some(
                (item) => item.id === knowledgeIds[0]
            )
        );

        console.log('✔ Search results for all supported types passed.');

        // --------------------------------------------------
        // 7. Pagination and duplicate checks
        // --------------------------------------------------

        const page1 = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 1,
            limit: 2,
        });

        const page2 = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 2,
            limit: 2,
        });

        assertTypedResponse(page1, 1, 2);
        assertTypedResponse(page2, 2, 2);

        assert.equal(page1.body.total, 3);
        assert.equal(page2.body.total, 3);

        assert.equal(page1.body.items.length, 2);
        assert.equal(page2.body.items.length, 1);

        const page1Ids = page1.body.items.map((item) => item.id);
        const page2Ids = page2.body.items.map((item) => item.id);

        assert.equal(
            new Set([...page1Ids, ...page2Ids]).size,
            3,
            'Pagination must not return duplicate records.'
        );

        console.log('✔ Pagination and duplicate checks passed.');

        // --------------------------------------------------
        // 8. Content privacy checks
        // --------------------------------------------------

        // Guest should see only public content.
        const guestPosts = await callSearch({
            q: searchTerm,
            type: 'posts',
        });

        assert.equal(guestPosts.body.total, 3);
        assert.ok(
            !guestPosts.body.items.some(
                (item) => item.id === privatePost.rows[0].id
            )
        );

        // Follower should see public + followers-only content.
        const followerPosts = await callSearch({
            q: searchTerm,
            type: 'posts',
            viewerId,
        });

        assert.equal(followerPosts.body.total, 4);
        assert.ok(
            followerPosts.body.items.some(
                (item) => item.id === privatePost.rows[0].id
            )
        );

        const guestDiscussions = await callSearch({
            q: searchTerm,
            type: 'discussions',
        });

        assert.equal(guestDiscussions.body.total, 1);
        assert.ok(
            !guestDiscussions.body.items.some(
                (item) => item.id === privateDiscussion.rows[0].id
            )
        );

        const followerDiscussions = await callSearch({
            q: searchTerm,
            type: 'discussions',
            viewerId,
        });

        assert.equal(followerDiscussions.body.total, 2);

        const guestKnowledge = await callSearch({
            q: searchTerm,
            type: 'knowledge',
        });

        assert.equal(guestKnowledge.body.total, 1);
        assert.ok(
            !guestKnowledge.body.items.some(
                (item) => item.id === privateKnowledge.rows[0].id
            )
        );

        const followerKnowledge = await callSearch({
            q: searchTerm,
            type: 'knowledge',
            viewerId,
        });

        assert.equal(followerKnowledge.body.total, 2);

        console.log('✔ Content privacy and total-count checks passed.');

        // --------------------------------------------------
        // 9. Private user profile search checks
        // --------------------------------------------------

        // Guest cannot find a private profile using its private headline.
        const guestHeadlineSearch = await callSearch({
            q: secretHeadline,
            type: 'users',
        });

        assert.equal(guestHeadlineSearch.body.total, 0);
        assert.ok(
            !guestHeadlineSearch.body.items.some(
                (item) => item.id === ownerId
            )
        );

        // Owner can find their own private headline.
        const ownerHeadlineSearch = await callSearch({
            q: secretHeadline,
            type: 'users',
            viewerId: ownerId,
        });

        assert.equal(ownerHeadlineSearch.body.total, 1);

        const ownerResult = ownerHeadlineSearch.body.items.find(
            (item) => item.id === ownerId
        );

        assert.ok(ownerResult);
        assert.equal(ownerResult.headline, secretHeadline);
        assert.equal(ownerResult.bio, secretBio);

        console.log('✔ Private user profile search checks passed.');

        // --------------------------------------------------
        // 10. Invalid input validation
        // --------------------------------------------------

        const invalidType = await callSearch({
            q: searchTerm,
            type: 'invalid',
        });

        assert.equal(invalidType.statusCode, 400);

        const emptyQuery = await callSearch({
            q: '   ',
            type: 'posts',
        });

        assert.equal(emptyQuery.statusCode, 400);

        const negativePage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: -1,
        });

        assert.equal(negativePage.statusCode, 400);

        const zeroPage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 0,
        });

        assert.equal(zeroPage.statusCode, 400);

        // Huge page offset should return 400 instead of database error.
        const hugePage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 999999999999999,
            limit: 50,
        });

        assert.equal(hugePage.statusCode, 400);
        assert.equal(
            hugePage.body.error,
            'Page offset is too large.'
        );

        const zeroLimit = await callSearch({
            q: searchTerm,
            type: 'posts',
            limit: 0,
        });

        assert.equal(zeroLimit.statusCode, 400);

        const largeLimit = await callSearch({
            q: searchTerm,
            type: 'posts',
            limit: 51,
        });

        assert.equal(largeLimit.statusCode, 400);

        console.log('✔ Invalid input validation checks passed.');

        // --------------------------------------------------
        // 11. Legacy search backward compatibility
        // --------------------------------------------------

        const legacySearch = await callSearch({
            q: searchTerm,
        });

        assert.equal(legacySearch.statusCode, 200);

        for (const key of [
            'posts',
            'discussions',
            'knowledge',
            'circles',
            'users',
        ]) {
            assert.ok(
                Array.isArray(legacySearch.body[key]),
                `Legacy response should contain ${key} array.`
            );
        }

        console.log('✔ Legacy search backward compatibility passed.');

        console.log('\nAll typed Search API tests passed successfully.');
    } finally {
        // --------------------------------------------------
        // Cleanup temporary test data
        // --------------------------------------------------

        if (knowledgeIds.length > 0) {
            await query(
                `DELETE FROM knowledge_articles WHERE id = ANY($1::uuid[])`,
                [knowledgeIds]
            );
        }

        if (discussionIds.length > 0) {
            await query(
                `DELETE FROM discussions WHERE id = ANY($1::uuid[])`,
                [discussionIds]
            );
        }

        if (postIds.length > 0) {
            await query(
                `DELETE FROM posts WHERE id = ANY($1::uuid[])`,
                [postIds]
            );
        }

        const userIds = [ownerId, viewerId].filter(Boolean);

        if (userIds.length > 0) {
            await query(
                `DELETE FROM users WHERE id = ANY($1::uuid[])`,
                [userIds]
            );
        }

        await closePool();
    }
};

run().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});