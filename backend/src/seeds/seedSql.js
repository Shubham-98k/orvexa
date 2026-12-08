import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getSeedPassword } from '../config/demoAccounts.js';
import { closePool, withTransaction } from '../db/client.js';
import { circleSeedProfiles } from './circleSeedData.js';

const userProfiles = [
  {
    username: 'shubham', email: 'shubham@orvexa.io', displayName: 'Shubham Pal',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=200&q=80',
    initials: 'SP', avatarColor: 'purple', headline: 'Curious mind · Building in public',
    bio: 'Exploring ideas, connecting perspectives and learning from the community.',
    platformRole: 'admin', followersCount: 124, followingCount: 38,
  },
  {
    username: 'jamie', email: 'jamie@orvexa.io', displayName: 'Jamie Scott',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    initials: 'JS', avatarColor: 'pink', headline: 'Culture Architect & Distributed Systems',
    bio: 'Researching rituals and communication patterns for remote teams.',
    platformRole: 'moderator', followersCount: 1274, followingCount: 82,
  },
  {
    username: 'alicia', email: 'alicia@orvexa.io', displayName: 'Alicia Lee',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    initials: 'AL', avatarColor: 'blue', headline: 'Product Designer & Lifelong Learner',
    bio: 'Obsessed with clear typography, intuitive flows and human agency.',
    platformRole: 'user', followersCount: 982, followingCount: 110,
  },
  {
    username: 'devon', email: 'devon@orvexa.io', displayName: 'Devon Martinez',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    initials: 'DM', avatarColor: 'gold', headline: 'Circular Economies & Community Resilience',
    bio: 'Connecting neighborhoods to share resources and collective intelligence.',
    platformRole: 'user', followersCount: 876, followingCount: 94,
  },
  {
    username: 'sarah', email: 'sarah@orvexa.io', displayName: 'Sarah Rodriguez',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
    initials: 'SR', avatarColor: 'purple', headline: 'AI Systems & Context Engineering',
    bio: 'Investigating assistive memory, user privacy and proactive agency.',
    platformRole: 'user', followersCount: 765, followingCount: 45,
  },
  {
    username: 'chloe', email: 'chloe@orvexa.io', displayName: 'Chloe Patel',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80',
    initials: 'CP', avatarColor: 'green', headline: 'Operations Thinker & Clarity Advocate',
    bio: 'Helping fast-moving teams cut through noise to find leverage.',
    platformRole: 'user', followersCount: 642, followingCount: 52,
  },
  {
    username: 'rahul', email: 'rahul@orvexa.io', displayName: 'Rahul Mehta',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
    initials: 'RM', avatarColor: 'blue', headline: 'Software Craftsman & Distributed Architecture',
    bio: 'Passionate about clean code, event-driven design and developer ergonomics.',
    platformRole: 'user', followersCount: 520, followingCount: 61,
  },
];

class SeedDryRunRollback extends Error {
  constructor(summary) {
    super('Seed dry run completed; transaction rolled back.');
    this.summary = summary;
  }
}

const blocksFromMarkdown = (content) => String(content || '')
  .split(/\n{2,}/)
  .map((part, index) => {
    const heading = part.match(/^#{1,3}\s+(.+)$/);
    return {
      id: `seed-block-${index + 1}`,
      type: heading ? 'heading2' : 'paragraph',
      content: heading ? heading[1] : part.trim(),
      data: {},
    };
  })
  .filter((block) => block.content);

const insertUser = async (client, profile, passwordHash) => {
  const result = await client.query(
    `INSERT INTO users (
       username, email, password_hash, display_name, avatar, initials, avatar_color,
       headline, bio, platform_role, followers_count, following_count
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (username) DO UPDATE
       SET display_name = EXCLUDED.display_name, avatar = EXCLUDED.avatar
     RETURNING id::text AS id, username, display_name AS "displayName",
               initials, avatar_color AS "avatarColor", platform_role AS "platformRole"`,
    [
      profile.username, profile.email, passwordHash, profile.displayName,
      profile.avatar, profile.initials, profile.avatarColor, profile.headline,
      profile.bio, profile.platformRole, profile.followersCount, profile.followingCount,
    ]
  );
  return result.rows[0];
};

const ensureSampleCircle = async (client, profile, owner, member, replyAuthor) => {
  await client.query(
    `INSERT INTO circles (
       name, slug, description, owner_id, icon, category, tags, avatar, cover_image,
       rules, welcome_message, community_guidelines, join_policy, visibility,
       status, settings
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open', 'public',
             'active', $13::jsonb)
     ON CONFLICT (slug) DO NOTHING`,
    [
      profile.name, profile.slug, profile.description, owner.id, profile.icon,
      profile.category, profile.tags, profile.avatar, profile.coverImage,
      profile.rules, profile.welcomeMessage, profile.communityGuidelines,
      JSON.stringify({
        allowVisitorPosts: false,
        allowVisitorDiscussions: false,
        allowMemberInvites: true,
        allowModeratorRemoval: true,
        allowModeratorAnnouncements: true,
        maxFeaturedContent: 5,
      }),
    ]
  );
  const circleResult = await client.query(
    `SELECT id::text AS id, owner_id::text AS "ownerId", group_conversation_id::text AS "groupConversationId"
     FROM circles WHERE slug = $1 FOR UPDATE`,
    [profile.slug]
  );
  const circle = circleResult.rows[0];
  if (!circle) throw new Error(`Failed to load seeded Circle "${profile.slug}" after insert.`);

  const members = new Map([[circle.ownerId, { id: circle.ownerId }], [owner.id, owner]]);
  if (member.id !== owner.id) members.set(member.id, member);
  for (const [userId, user] of members) {
    await client.query(
      `INSERT INTO circle_memberships (circle_id, user_id, role, status, joined_at)
       VALUES ($1, $2, $3, 'active', NOW())
       ON CONFLICT (circle_id, user_id) DO NOTHING`,
      [circle.id, userId, userId === circle.ownerId ? 'owner' : 'member']
    );
  }
  const memberIds = [...members.keys()];
  let conversationId = circle.groupConversationId;
  if (!conversationId) {
    const inserted = await client.query(
      `INSERT INTO conversations (type, circle_id, created_by)
       VALUES ('circle_group', $1, $2)
       ON CONFLICT (circle_id) WHERE type = 'circle_group' AND circle_id IS NOT NULL
       DO NOTHING
       RETURNING id::text AS id`,
      [circle.id, circle.ownerId]
    );
    conversationId = inserted.rows[0]?.id;
    if (!conversationId) {
      const existing = await client.query(
        `SELECT id::text AS id FROM conversations
         WHERE type = 'circle_group' AND circle_id = $1`,
        [circle.id]
      );
      conversationId = existing.rows[0]?.id;
    }
    if (!conversationId) throw new Error(`Failed to create group conversation for Circle "${profile.slug}".`);
    await client.query(
      'UPDATE circles SET group_conversation_id = $2 WHERE id = $1',
      [circle.id, conversationId]
    );
  }
  for (const userId of memberIds) {
    await client.query(
      `INSERT INTO conversation_participants (conversation_id, user_id)
       VALUES ($1, $2) ON CONFLICT (conversation_id, user_id) DO NOTHING`,
      [conversationId, userId]
    );
  }
  await client.query(
    `UPDATE circles
     SET members_count = (
       SELECT COUNT(*)::int FROM circle_memberships
       WHERE circle_id = $1 AND status = 'active'
     ), updated_at = NOW()
     WHERE id = $1`,
    [circle.id]
  );

  await insertSamplePost(client, profile, circle.id, owner, replyAuthor);
  await insertSampleDiscussion(client, profile, circle.id, owner, replyAuthor);
  await insertSampleKnowledge(client, profile, circle.id, owner);
  await client.query(
    `INSERT INTO circle_announcements (circle_id, author_id, title, body, pinned, status)
     SELECT $1, $2, $3::varchar, $4, TRUE, 'active'
     WHERE NOT EXISTS (
       SELECT 1 FROM circle_announcements WHERE circle_id = $1 AND title = $3::varchar
     )`,
    [circle.id, circle.ownerId, profile.announcement.title, profile.announcement.body]
  );
};

const insertSamplePost = async (client, profile, circleId, owner, replyAuthor) => {
  const found = await client.query(
    'SELECT id::text AS id FROM posts WHERE author_id = $1 AND title = $2 LIMIT 1',
    [owner.id, profile.post.title]
  );
  let postId = found.rows[0]?.id;
  if (!postId) {
    const inserted = await client.query(
      `INSERT INTO posts (
         author_id, author_name, author_initials, author_color, circle_id,
         title, body, image_url, tags, visibility, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'public', 'published')
       RETURNING id::text AS id`,
      [
        owner.id, owner.displayName, owner.initials, owner.avatarColor, circleId,
        profile.post.title, profile.post.body, profile.post.imageUrl, profile.post.tags,
      ]
    );
    postId = inserted.rows[0].id;
  }
  if (replyAuthor.id !== owner.id) {
    await client.query(
      `INSERT INTO post_replies (
         post_id, author_id, author_name, author_initials, author_color, body
       )
       SELECT $1, $2, $3, $4, $5, $6
       WHERE NOT EXISTS (
         SELECT 1 FROM post_replies WHERE post_id = $1 AND author_id = $2 AND body = $6
       )`,
      [
        postId, replyAuthor.id, replyAuthor.displayName, replyAuthor.initials,
        replyAuthor.avatarColor,
        'A small, practical change can make the next step easier for everyone. Share what you tried and what you learned.',
      ]
    );
  }
  await client.query(
    `UPDATE posts SET comment_count = (
       SELECT COUNT(*)::int FROM post_replies WHERE post_id = $1
     ), updated_at = NOW() WHERE id = $1`,
    [postId]
  );
};

const insertSampleDiscussion = async (client, profile, circleId, owner, replyAuthor) => {
  const found = await client.query(
    'SELECT id::text AS id FROM discussions WHERE author_id = $1 AND title = $2 LIMIT 1',
    [owner.id, profile.discussion.title]
  );
  let discussionId = found.rows[0]?.id;
  if (!discussionId) {
    const inserted = await client.query(
      `INSERT INTO discussions (
         author_id, author_name, author_initials, author_color, circle_id,
         title, body, category, tags, visibility, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'public', 'open')
       RETURNING id::text AS id`,
      [
        owner.id, owner.displayName, owner.initials, owner.avatarColor, circleId,
        profile.discussion.title, profile.discussion.body,
        profile.discussion.category, profile.discussion.tags,
      ]
    );
    discussionId = inserted.rows[0].id;
  }
  if (replyAuthor.id !== owner.id) {
    await client.query(
      `INSERT INTO discussion_contributions (
         discussion_id, author_id, author_name, author_initials, author_color, body
       )
       SELECT $1, $2, $3, $4, $5, $6
       WHERE NOT EXISTS (
         SELECT 1 FROM discussion_contributions
         WHERE discussion_id = $1 AND author_id = $2 AND body = $6
       )`,
      [
        discussionId, replyAuthor.id, replyAuthor.displayName, replyAuthor.initials,
        replyAuthor.avatarColor,
        'A useful next step is to try one small change, note what happened, and compare the result with the original goal.',
      ]
    );
  }
  await client.query(
    `UPDATE discussions
     SET comments_count = (
           SELECT COUNT(*)::int FROM discussion_contributions
           WHERE discussion_id = $1 AND status = 'active'
         ),
         contributors_count = (
           SELECT COUNT(DISTINCT author_id)::int FROM discussion_contributions
           WHERE discussion_id = $1 AND status = 'active'
         ) + 1,
         updated_at = NOW()
     WHERE id = $1`,
    [discussionId]
  );
};

const insertSampleKnowledge = async (client, profile, circleId, owner) => {
  const found = await client.query(
    'SELECT id FROM knowledge_articles WHERE author_id = $1 AND title = $2 LIMIT 1',
    [owner.id, profile.knowledge.title]
  );
  if (found.rowCount) return;
  const body = profile.knowledge.content;
  const words = body.split(/\s+/).filter(Boolean).length;
  await client.query(
    `INSERT INTO knowledge_articles (
       author_id, author_name, author_initials, author_color, circle_id, visibility,
       title, summary, content, body, cover_image, format, category, topics, tags,
       read_time, reading_time_minutes, origin_type, source, status, published_at
     )
     VALUES ($1, $2, $3, $4, $5, 'public', $6, $7, $8, $9::jsonb, $10, $11, $12,
             $13, $13, $14, $15, 'independent', 'Independent article', 'published', NOW())`,
    [
      owner.id, owner.displayName, owner.initials, owner.avatarColor, circleId,
      profile.knowledge.title, profile.knowledge.summary, body,
      JSON.stringify(blocksFromMarkdown(body)), profile.knowledge.coverImage,
      profile.knowledge.format, profile.knowledge.category, profile.knowledge.tags,
      `${Math.max(1, Math.ceil(words / 200))} min read`, Math.max(1, Math.ceil(words / 200)),
    ]
  );
};

export const seedDatabase = async ({ dryRun = false } = {}) => {
  if (process.env.SEED_DEMO_DATA !== 'true') {
    console.log('[Seed] Demo seed skipped; set SEED_DEMO_DATA=true to insert sample content.');
    return { skipped: true };
  }

  const passwordHash = await bcrypt.hash(getSeedPassword(), 10);
  try {
    const result = await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('orvexa-demo-seed'))");
      const users = new Map();
      for (const profile of userProfiles) {
        const user = await insertUser(client, profile, passwordHash);
        users.set(user.username, user);
      }
      const defaultOwner = users.get('shubham');
      const profiles = circleSeedProfiles;
      for (let index = 0; index < profiles.length; index += 1) {
        const profile = profiles[index];
        const owner = users.get(profile.ownerUsername) || defaultOwner;
        const replyAuthor = [...users.values()].find((user) => user.id !== owner.id);
        if (!replyAuthor) throw new Error(`No reply author is available for seeded Circle "${profile.slug}".`);
        await ensureSampleCircle(client, profile, owner, defaultOwner, replyAuthor);
      }
      const summary = { users: users.size, circles: profiles.length };
      if (dryRun) throw new SeedDryRunRollback(summary);
      return summary;
    });
    console.log(`[Seed] PostgreSQL demo seed completed: ${result.users} users and ${result.circles} Circles.`);
    return result;
  } catch (error) {
    if (!(error instanceof SeedDryRunRollback)) throw error;
    console.log(`[Seed] PostgreSQL demo seed dry run passed and was rolled back: ${error.summary.users} users, ${error.summary.circles} Circles.`);
    return { ...error.summary, dryRun: true };
  }
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  seedDatabase({ dryRun: process.argv.includes('--dry-run') })
    .catch((error) => {
      console.error('[Seed] PostgreSQL demo seed failed:', error);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
