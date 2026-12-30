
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

const callSearch = async ({
    q,
    type,
    page,
    limit,
    viewerId = null,
    rawQuery,
}) => {
    const req = {
        query: rawQuery ?? {
            ...(q !== undefined ? { q } : {}),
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

const assertNoDuplicates = (firstPage, secondPage, expectedTotal) => {
    const firstIds = firstPage.body.items.map((item) => item.id);
    const secondIds = secondPage.body.items.map((item) => item.id);

    assert.equal(
        new Set([...firstIds, ...secondIds]).size,
        expectedTotal,
        'Pagination must not return duplicate records.'
    );
};

const run = async () => {
    const suffix = crypto.randomBytes(5).toString('hex');
    const searchTerm = `searchtest_${suffix}`;

    const ownerUsername = `searchowner_${suffix}`;
    const viewerUsername = `searchviewer_${suffix}`;
    const nonFollowerUsername = `searchnonfollower_${suffix}`;

    const secretHeadline = `privateheadline_${suffix}`;
    const secretBio = `privatebio_${suffix}`;

    const followersHeadline = `followersheadline_${suffix}`;

    let ownerId = null;
    let viewerId = null;
    let nonFollowerId = null;
    let followersProfileId = null;
    let circleId = null;

    const userIds = [];
    const paginationUserIds = [];

    const postIds = [];
    const publicPostIds = [];

    const discussionIds = [];
    const publicDiscussionIds = [];

    const knowledgeIds = [];
    const publicKnowledgeIds = [];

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
        userIds.push(ownerId);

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
        userIds.push(viewerId);

        const nonFollowerInsert = await query(
            `INSERT INTO users (
                username,
                email,
                password_hash,
                display_name,
                initials,
                avatar_color
            )
            VALUES ($1, $2, 'hash', 'Search Test Non Follower', 'SN', 'red')
            RETURNING id::text AS id`,
            [
                nonFollowerUsername,
                `${nonFollowerUsername}@example.com`,
            ]
        );

        nonFollowerId = nonFollowerInsert.rows[0].id;
        userIds.push(nonFollowerId);

        await query(
            `INSERT INTO user_followers (follower_id, following_id)
             VALUES ($1, $2)`,
            [viewerId, ownerId]
        );

        // --------------------------------------------------
        // 2. Create followers-only profile
        // --------------------------------------------------

        const followersProfileInsert = await query(
            `INSERT INTO users (
                username,
                email,
                password_hash,
                display_name,
                initials,
                avatar_color,
                headline,
                privacy_profile_visibility
            )
            VALUES ($1, $2, 'hash', 'Followers Profile', 'FP', 'purple', $3, 'followers')
            RETURNING id::text AS id`,
            [
                `followersprofile_${suffix}`,
                `followersprofile_${suffix}@example.com`,
                followersHeadline,
            ]
        );

        followersProfileId = followersProfileInsert.rows[0].id;
        userIds.push(followersProfileId);

        await query(
            `INSERT INTO user_followers (follower_id, following_id)
             VALUES ($1, $2)`,
            [viewerId, followersProfileId]
        );

        // --------------------------------------------------
        // 3. Create three public posts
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
            publicPostIds.push(result.rows[0].id);
        }

        // Followers-only post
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
        // 4. Create discussions
        // --------------------------------------------------

        for (let i = 1; i <= 3; i++) {
            const result = await query(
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
                    `${searchTerm} public discussion ${i}`,
                    `Public discussion pagination test ${i}.`,
                ]
            );

            discussionIds.push(result.rows[0].id);
            publicDiscussionIds.push(result.rows[0].id);
        }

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
        // 5. Create knowledge articles
        // --------------------------------------------------

        for (let i = 1; i <= 3; i++) {
            const result = await query(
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
                    `${searchTerm} public knowledge ${i}`,
                    `Public knowledge pagination test ${i}.`,
                    'Knowledge article content.',
                ]
            );

            knowledgeIds.push(result.rows[0].id);
            publicKnowledgeIds.push(result.rows[0].id);
        }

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
        // 6. Create private circle and circle-only post
        // --------------------------------------------------
        const circleInsert = await query(
            `INSERT INTO circles (
                name,
                slug,
                description,
                owner_id,
                visibility,
                status
                )
                VALUES ($1, $2, 'Circle created for search privacy tests', $3, 'private', 'active')
                RETURNING id::text AS id`,
            [
                `Search Test Circle ${suffix}`,
                `search-test-circle-${suffix}`,
                ownerId,
            ]
        );

        circleId = circleInsert.rows[0].id;

        await query(
            `INSERT INTO circle_memberships (
                circle_id,
                user_id,
                role,
                status
            )
            VALUES ($1, $2, 'member', 'active')`,
            [circleId, viewerId]
        );

        const circlePost = await query(
            `INSERT INTO posts (
                author_id,
                circle_id,
                title,
                body,
                visibility,
                status
            )
            VALUES ($1, $2, $3, $4, 'circle', 'published')
            RETURNING id::text AS id`,
            [
                ownerId,
                circleId,
                `${searchTerm} private circle post`,
                'This post is visible only to circle members.',
            ]
        );

        postIds.push(circlePost.rows[0].id);

        // --------------------------------------------------
        // 7. Create content with excluded statuses
        // --------------------------------------------------

        const hiddenPost = await query(
            `INSERT INTO posts (
                author_id,
                title,
                body,
                visibility,
                status
            )
            VALUES ($1, $2, $3, 'public', 'hidden')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} hidden post`,
                'This post must not appear in search.',
            ]
        );

        postIds.push(hiddenPost.rows[0].id);

        const removedPost = await query(
            `INSERT INTO posts (
                author_id,
                title,
                body,
                visibility,
                status
            )
            VALUES ($1, $2, $3, 'public', 'removed')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} removed post`,
                'This post must not appear in search.',
            ]
        );

        postIds.push(removedPost.rows[0].id);

        const closedDiscussion = await query(
            `INSERT INTO discussions (
                author_id,
                title,
                body,
                visibility,
                status
            )
            VALUES ($1, $2, $3, 'public', 'closed')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} closed discussion`,
                'Closed discussion must not appear.',
            ]
        );

        discussionIds.push(closedDiscussion.rows[0].id);

        const removedDiscussion = await query(
            `INSERT INTO discussions (
                author_id,
                title,
                body,
                visibility,
                status
            )
            VALUES ($1, $2, $3, 'public', 'removed')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} removed discussion`,
                'Removed discussion must not appear.',
            ]
        );

        discussionIds.push(removedDiscussion.rows[0].id);

        const draftKnowledge = await query(
            `INSERT INTO knowledge_articles (
                author_id,
                title,
                summary,
                content,
                visibility,
                status
            )
            VALUES ($1, $2, $3, $4, 'public', 'draft')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} draft knowledge`,
                'Draft knowledge must not appear.',
                'Draft content.',
            ]
        );

        knowledgeIds.push(draftKnowledge.rows[0].id);

        const removedKnowledge = await query(
            `INSERT INTO knowledge_articles (
                author_id,
                title,
                summary,
                content,
                visibility,
                status
            )
            VALUES ($1, $2, $3, $4, 'public', 'removed')
            RETURNING id::text AS id`,
            [
                ownerId,
                `${searchTerm} removed knowledge`,
                'Removed knowledge must not appear.',
                'Removed content.',
            ]
        );

        knowledgeIds.push(removedKnowledge.rows[0].id);

        // --------------------------------------------------
        // 8. Create users for deterministic pagination
        // --------------------------------------------------

        for (let i = 1; i <= 3; i++) {
            const result = await query(
                `INSERT INTO users (
                    username,
                    email,
                    password_hash,
                    display_name,
                    initials,
                    avatar_color
                )
                VALUES ($1, $2, 'hash', $3, 'PT', 'orange')
                RETURNING id::text AS id`,
                [
                    `${searchTerm}_pagination_${i}`,
                    `${searchTerm}_pagination_${i}@example.com`,
                    `${searchTerm} Pagination User ${i}`,
                ]
            );

            const id = result.rows[0].id;
            userIds.push(id);
            paginationUserIds.push(id);
        }

        const fixedCreatedAt = new Date('2020-01-01T00:00:00.000Z');

        await query(
            `UPDATE users
             SET followers_count = 7,
                 created_at = $2
             WHERE id = ANY($1::uuid[])`,
            [paginationUserIds, fixedCreatedAt]
        );

        // --------------------------------------------------
        // 9. Typed search response tests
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
        // 10. Verify actual results for all four types
        // --------------------------------------------------

        const userSearch = await callSearch({
            q: ownerUsername,
            type: 'users',
        });

        assert.equal(userSearch.body.total, 1);
        assert.ok(
            userSearch.body.items.some((item) => item.id === ownerId)
        );

        const atUserSearch = await callSearch({
            q: `@${ownerUsername}`,
            type: 'users',
        });

        assert.equal(atUserSearch.statusCode, 200);
        assert.equal(atUserSearch.body.total, 1);
        assert.ok(
            atUserSearch.body.items.some((item) => item.id === ownerId)
        );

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

        for (const publicPostId of publicPostIds) {
            assert.ok(
                postSearch.body.items.some(
                    (item) => item.id === publicPostId
                ),
                `Public post ${publicPostId} should appear in search results.`
            );
        }

        assert.ok(
            !postSearch.body.items.some(
                (item) => item.id === privatePost.rows[0].id
            ),
            'Followers-only post should not appear for a guest.'
        );

        const discussionSearch = await callSearch({
            q: searchTerm,
            type: 'discussions',
        });

        assert.equal(discussionSearch.body.total, 3);

        for (const discussionId of publicDiscussionIds) {
            assert.ok(
                discussionSearch.body.items.some(
                    (item) => item.id === discussionId
                )
            );
        }

        const knowledgeSearch = await callSearch({
            q: searchTerm,
            type: 'knowledge',
        });

        assert.equal(knowledgeSearch.body.total, 3);

        for (const knowledgeId of publicKnowledgeIds) {
            assert.ok(
                knowledgeSearch.body.items.some(
                    (item) => item.id === knowledgeId
                )
            );
        }

        console.log('✔ Search results for all supported types passed.');

        // --------------------------------------------------
        // 11. Posts pagination and duplicate checks
        // --------------------------------------------------

        const postPage1 = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 1,
            limit: 2,
        });

        const postPage2 = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 2,
            limit: 2,
        });

        assertTypedResponse(postPage1, 1, 2);
        assertTypedResponse(postPage2, 2, 2);

        assert.equal(postPage1.body.total, 3);
        assert.equal(postPage2.body.total, 3);
        assert.equal(postPage1.body.items.length, 2);
        assert.equal(postPage2.body.items.length, 1);

        assertNoDuplicates(postPage1, postPage2, 3);

        // --------------------------------------------------
        // 12. Users pagination and deterministic ordering
        // --------------------------------------------------

        const userPage1 = await callSearch({
            q: searchTerm,
            type: 'users',
            page: 1,
            limit: 2,
        });

        const userPage2 = await callSearch({
            q: searchTerm,
            type: 'users',
            page: 2,
            limit: 2,
        });

        assertTypedResponse(userPage1, 1, 2);
        assertTypedResponse(userPage2, 2, 2);

        assert.equal(userPage1.body.total, 3);
        assert.equal(userPage2.body.total, 3);
        assert.equal(userPage1.body.items.length, 2);
        assert.equal(userPage2.body.items.length, 1);

        assertNoDuplicates(userPage1, userPage2, 3);

        const actualUserOrder = [
            ...userPage1.body.items,
            ...userPage2.body.items,
        ].map((item) => item.id);

        const expectedUserOrder = [...paginationUserIds].sort();

        assert.deepEqual(
            actualUserOrder,
            expectedUserOrder,
            'Users with equal followers_count and created_at must use id ASC as tie-breaker.'
        );

        // --------------------------------------------------
        // 13. Discussions pagination and duplicate checks
        // --------------------------------------------------

        const discussionPage1 = await callSearch({
            q: searchTerm,
            type: 'discussions',
            page: 1,
            limit: 2,
        });

        const discussionPage2 = await callSearch({
            q: searchTerm,
            type: 'discussions',
            page: 2,
            limit: 2,
        });

        assertTypedResponse(discussionPage1, 1, 2);
        assertTypedResponse(discussionPage2, 2, 2);

        assert.equal(discussionPage1.body.total, 3);
        assert.equal(discussionPage2.body.total, 3);
        assert.equal(discussionPage1.body.items.length, 2);
        assert.equal(discussionPage2.body.items.length, 1);

        assertNoDuplicates(discussionPage1, discussionPage2, 3);

        // --------------------------------------------------
        // 14. Knowledge pagination and duplicate checks
        // --------------------------------------------------

        const knowledgePage1 = await callSearch({
            q: searchTerm,
            type: 'knowledge',
            page: 1,
            limit: 2,
        });

        const knowledgePage2 = await callSearch({
            q: searchTerm,
            type: 'knowledge',
            page: 2,
            limit: 2,
        });

        assertTypedResponse(knowledgePage1, 1, 2);
        assertTypedResponse(knowledgePage2, 2, 2);

        assert.equal(knowledgePage1.body.total, 3);
        assert.equal(knowledgePage2.body.total, 3);
        assert.equal(knowledgePage1.body.items.length, 2);
        assert.equal(knowledgePage2.body.items.length, 1);

        assertNoDuplicates(knowledgePage1, knowledgePage2, 3);

        console.log('✔ Pagination and deterministic ordering checks passed.');

        // --------------------------------------------------
        // 15. Content privacy checks
        // --------------------------------------------------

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

        const followerPosts = await callSearch({
            q: searchTerm,
            type: 'posts',
            viewerId,
        });

        assert.equal(followerPosts.body.total, 5);

        assert.ok(
            followerPosts.body.items.some(
                (item) => item.id === privatePost.rows[0].id
            )
        );

        const guestDiscussions = await callSearch({
            q: searchTerm,
            type: 'discussions',
        });

        assert.equal(guestDiscussions.body.total, 3);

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

        assert.equal(followerDiscussions.body.total, 4);

        const guestKnowledge = await callSearch({
            q: searchTerm,
            type: 'knowledge',
        });

        assert.equal(guestKnowledge.body.total, 3);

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

        assert.equal(followerKnowledge.body.total, 4);

        // Logged-in non-follower should have the same access as guest.
        const nonFollowerPosts = await callSearch({
            q: searchTerm,
            type: 'posts',
            viewerId: nonFollowerId,
        });

        assert.equal(nonFollowerPosts.body.total, guestPosts.body.total);

        assert.ok(
            !nonFollowerPosts.body.items.some(
                (item) => item.id === privatePost.rows[0].id
            )
        );

        assert.ok(
            !nonFollowerPosts.body.items.some(
                (item) => item.id === circlePost.rows[0].id
            )
        );

        const nonFollowerDiscussions = await callSearch({
            q: searchTerm,
            type: 'discussions',
            viewerId: nonFollowerId,
        });

        assert.equal(
            nonFollowerDiscussions.body.total,
            guestDiscussions.body.total
        );

        const nonFollowerKnowledge = await callSearch({
            q: searchTerm,
            type: 'knowledge',
            viewerId: nonFollowerId,
        });

        assert.equal(
            nonFollowerKnowledge.body.total,
            guestKnowledge.body.total
        );

        console.log('✔ Content privacy and non-follower checks passed.');

        // --------------------------------------------------
        // 16. Private circle visibility checks
        // --------------------------------------------------

        const guestCircleSearch = await callSearch({
            q: searchTerm,
            type: 'posts',
        });

        assert.ok(
            !guestCircleSearch.body.items.some(
                (item) => item.id === circlePost.rows[0].id
            )
        );

        const memberCircleSearch = await callSearch({
            q: searchTerm,
            type: 'posts',
            viewerId,
        });

        assert.ok(
            memberCircleSearch.body.items.some(
                (item) => item.id === circlePost.rows[0].id
            ),
            'Active circle member should see circle-only post.'
        );

        const nonMemberCircleSearch = await callSearch({
            q: searchTerm,
            type: 'posts',
            viewerId: nonFollowerId,
        });

        assert.ok(
            !nonMemberCircleSearch.body.items.some(
                (item) => item.id === circlePost.rows[0].id
            ),
            'Non-member should not see private circle post.'
        );

        console.log('✔ Private circle visibility checks passed.');

        // --------------------------------------------------
        // 17. Excluded content status checks
        // --------------------------------------------------

        const statusPostSearch = await callSearch({
            q: searchTerm,
            type: 'posts',
        });

        assert.equal(statusPostSearch.body.total, 3);

        for (const excludedId of [
            hiddenPost.rows[0].id,
            removedPost.rows[0].id,
        ]) {
            assert.ok(
                !statusPostSearch.body.items.some(
                    (item) => item.id === excludedId
                ),
                `Excluded post ${excludedId} must not appear.`
            );
        }

        const statusDiscussionSearch = await callSearch({
            q: searchTerm,
            type: 'discussions',
        });

        assert.equal(statusDiscussionSearch.body.total, 3);

        for (const excludedId of [
            closedDiscussion.rows[0].id,
            removedDiscussion.rows[0].id,
        ]) {
            assert.ok(
                !statusDiscussionSearch.body.items.some(
                    (item) => item.id === excludedId
                ),
                `Excluded discussion ${excludedId} must not appear.`
            );
        }

        const statusKnowledgeSearch = await callSearch({
            q: searchTerm,
            type: 'knowledge',
        });

        assert.equal(statusKnowledgeSearch.body.total, 3);

        for (const excludedId of [
            draftKnowledge.rows[0].id,
            removedKnowledge.rows[0].id,
        ]) {
            assert.ok(
                !statusKnowledgeSearch.body.items.some(
                    (item) => item.id === excludedId
                ),
                `Excluded knowledge article ${excludedId} must not appear.`
            );
        }

        console.log('✔ Excluded content status checks passed.');

        // --------------------------------------------------
        // 18. Private profile search checks
        // --------------------------------------------------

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

        const followerPrivateHeadlineSearch = await callSearch({
            q: secretHeadline,
            type: 'users',
            viewerId,
        });

        assert.equal(followerPrivateHeadlineSearch.body.total, 0);

        assert.ok(
            !followerPrivateHeadlineSearch.body.items.some(
                (item) => item.id === ownerId
            )
        );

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

        // Followers-only profile: follower can search headline.
        const followerProfileSearch = await callSearch({
            q: followersHeadline,
            type: 'users',
            viewerId,
        });

        assert.equal(followerProfileSearch.body.total, 1);

        assert.ok(
            followerProfileSearch.body.items.some(
                (item) => item.id === followersProfileId
            )
        );

        // Guest cannot search followers-only headline.
        const guestFollowersProfileSearch = await callSearch({
            q: followersHeadline,
            type: 'users',
        });

        assert.equal(guestFollowersProfileSearch.body.total, 0);

        assert.ok(
            !guestFollowersProfileSearch.body.items.some(
                (item) => item.id === followersProfileId
            )
        );

        // Logged-in non-follower cannot search followers-only headline.
        const nonFollowerProfileSearch = await callSearch({
            q: followersHeadline,
            type: 'users',
            viewerId: nonFollowerId,
        });

        assert.equal(nonFollowerProfileSearch.body.total, 0);

        assert.ok(
            !nonFollowerProfileSearch.body.items.some(
                (item) => item.id === followersProfileId
            )
        );

        console.log('✔ Private and followers-only profile checks passed.');

        // --------------------------------------------------
        // 19. Out-of-range pagination
        // --------------------------------------------------

        const outOfRangePage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 99,
            limit: 2,
        });

        assertTypedResponse(outOfRangePage, 99, 2);
        assert.equal(outOfRangePage.body.total, 3);
        assert.deepEqual(outOfRangePage.body.items, []);

        console.log('✔ Out-of-range pagination check passed.');

        // --------------------------------------------------
        // 20. Invalid input validation
        // --------------------------------------------------

        const invalidType = await callSearch({
            q: searchTerm,
            type: 'invalid',
        });

        assert.equal(invalidType.statusCode, 400);

        const emptyType = await callSearch({
            q: searchTerm,
            type: '',
        });

        assert.equal(emptyType.statusCode, 400);

        const emptyQuery = await callSearch({
            q: '   ',
            type: 'posts',
        });

        assert.equal(emptyQuery.statusCode, 400);

        const missingQuery = await callSearch({
            type: 'posts',
        });

        assert.equal(missingQuery.statusCode, 400);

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

        const invalidPageText = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 'abc',
        });

        assert.equal(invalidPageText.statusCode, 400);

        const decimalPage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: '1.5',
        });

        assert.equal(decimalPage.statusCode, 400);

        const invalidLimit = await callSearch({
            q: searchTerm,
            type: 'posts',
            limit: 'abc',
        });

        assert.equal(invalidLimit.statusCode, 400);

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

        const repeatedPage = await callSearch({
            rawQuery: {
                q: searchTerm,
                type: 'posts',
                page: ['1', '2'],
            },
        });

        assert.equal(repeatedPage.statusCode, 400);

        const hugePage = await callSearch({
            q: searchTerm,
            type: 'posts',
            page: 9007199254740991,
            limit: 50,
        });

        assert.equal(hugePage.statusCode, 400);
        assert.equal(
            hugePage.body.error,
            'Page offset is too large.'
        );

        console.log('✔ Invalid input validation checks passed.');

        // --------------------------------------------------
        // 21. Legacy search backward compatibility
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

        assert.ok(
            !legacySearch.body.posts.some(
                (item) => item.id === privatePost.rows[0].id
            ),
            'Legacy guest search should not include followers-only posts.'
        );

        assert.ok(
            !legacySearch.body.posts.some(
                (item) => item.id === circlePost.rows[0].id
            ),
            'Legacy guest search should not include private circle posts.'
        );

        console.log('✔ Legacy search backward compatibility passed.');

        console.log('\nAll typed Search API tests passed successfully.');
    } finally {
        // --------------------------------------------------
        // Cleanup temporary test data
        // --------------------------------------------------

        if (knowledgeIds.length > 0) {
            await query(
                `DELETE FROM knowledge_articles
                 WHERE id = ANY($1::uuid[])`,
                [knowledgeIds]
            );
        }

        if (discussionIds.length > 0) {
            await query(
                `DELETE FROM discussions
                 WHERE id = ANY($1::uuid[])`,
                [discussionIds]
            );
        }

        if (postIds.length > 0) {
            await query(
                `DELETE FROM posts
                 WHERE id = ANY($1::uuid[])`,
                [postIds]
            );
        }

        if (circleId) {
            await query(
                `DELETE FROM circles WHERE id = $1`,
                [circleId]
            );
        }

        if (userIds.length > 0) {
            await query(
                `DELETE FROM users
                 WHERE id = ANY($1::uuid[])`,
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
