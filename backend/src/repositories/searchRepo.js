import { query } from '../db/client.js';
import { accessibleContentSql } from './contentAccess.js';
import { searchUsers } from './userRepo.js';

const containsTerm = (column) => `position(lower($1) IN lower(COALESCE(${column}, ''))) > 0`;
const MAX_KNOWLEDGE_RESULTS = 3;
const MAX_ARTICLE_CONTEXT_CHARS = 2400;
const MAX_TOTAL_CONTEXT_CHARS = 6000;
const TEXT_BLOCK_TYPES = new Set(['paragraph', 'callout', 'quote', 'code', 'sourceCitation']);
const HEADING_BLOCK_TYPES = new Set(['heading1', 'heading2', 'heading3']);
const QUESTION_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'could', 'did',
  'do', 'does', 'for', 'from', 'how', 'i', 'in', 'is', 'it', 'of', 'on',
  'or', 'that', 'the', 'this', 'to', 'was', 'we', 'what', 'when', 'where',
  'which', 'who', 'why', 'with', 'would', 'you',
]);

const getQuestionKeywords = (question) => new Set(
  (question.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((word) => !QUESTION_STOP_WORDS.has(word))
);

const prioritizeTextSections = (sections, question) => {
  const keywords = getQuestionKeywords(question);
  return sections
    .map((section, index) => {
      const sectionKeywords = (`${section.heading || ''} ${section.text}`.toLowerCase().match(/[a-z0-9]+/g) || []);
      const relevance = new Set(sectionKeywords.filter((word) => keywords.has(word))).size;
      return { ...section, index, relevance };
    })
    .sort((left, right) => right.relevance - left.relevance || left.index - right.index);
};

const getStructuredArticleText = (body, question) => {
  let blocks = body;
  if (typeof blocks === 'string') {
    try {
      blocks = JSON.parse(blocks);
    } catch {
      blocks = null;
    }
  }
  if (!Array.isArray(blocks)) return '';

  let heading = '';
  const sections = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) continue;
    const text = typeof block.content === 'string' ? block.content.trim() : '';
    if (!text) continue;
    if (HEADING_BLOCK_TYPES.has(block.type)) {
      heading = text;
    } else if (TEXT_BLOCK_TYPES.has(block.type)) {
      sections.push({ heading, text });
    }
  }
  return prioritizeTextSections(sections, question)
    .map(({ heading: sectionHeading, text }) => (
      sectionHeading ? `${sectionHeading}\n${text}` : text
    ))
    .join('\n\n');
};

const getArticleContext = (article, availableChars, question) => {
  const structuredText = getStructuredArticleText(article.body, question);
  const fallbackText = typeof article.content === 'string' ? article.content.trim() : '';
  const prioritizedFallback = prioritizeTextSections(
    fallbackText
      .split(/\n\s*\n/)
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({ heading: '', text })),
    question
  )
    .map(({ text }) => text)
    .join('\n\n');
  const articleText = structuredText || prioritizedFallback;
  if (!articleText || availableChars <= 0) return '';

  const contextLimit = Math.min(MAX_ARTICLE_CONTEXT_CHARS, availableChars);
  const title = typeof article.title === 'string' ? article.title.trim() : '';
  const fullContext = title ? `${title}\n\n${articleText}` : articleText;
  return fullContext.slice(0, contextLimit).trim();
};

export async function retrievePublicKnowledgeArticles(question) {
  if (typeof question !== 'string' || !question.trim()) return [];

  const ranked = await query(
    `WITH search_terms AS (
       SELECT websearch_to_tsquery('english', $1) AS query
     ),
     ranked_articles AS (
       SELECT k.id,
              k.published_at,
              ts_rank(
                to_tsvector(
                  'english',
                  COALESCE(k.title, '') || ' ' || COALESCE(k.subtitle, '') || ' '
                    || COALESCE(k.summary, '') || ' ' || COALESCE(k.content, '')
                ),
                search_terms.query
              ) AS relevance
       FROM knowledge_articles k
       CROSS JOIN search_terms
       WHERE k.status = 'published'
         AND k.visibility = 'public'
         AND to_tsvector(
           'english',
           COALESCE(k.title, '') || ' ' || COALESCE(k.subtitle, '') || ' '
             || COALESCE(k.summary, '') || ' ' || COALESCE(k.content, '')
         ) @@ search_terms.query
     )
     SELECT id::text AS "id", relevance
     FROM ranked_articles
     ORDER BY relevance DESC, published_at DESC
     LIMIT ${MAX_KNOWLEDGE_RESULTS}`,
    [question.trim()]
  );
  const rankedIds = ranked.rows.map((article) => article.id);
  if (!rankedIds.length) return [];

  const verified = await query(
    `SELECT k.id::text AS "id", k.title, k.subtitle, k.summary, k.content, k.body,
            COALESCE(k.author_name, u.display_name) AS "authorName"
     FROM knowledge_articles k
     JOIN users u ON u.id = k.author_id
     WHERE k.id = ANY($1::uuid[])
       AND k.status = 'published'
       AND k.visibility = 'public'`,
    [rankedIds]
  );
  const verifiedById = new Map(verified.rows.map((article) => [article.id, article]));

  const results = [];
  let totalContextChars = 0;
  for (const { id } of ranked.rows) {
    const article = verifiedById.get(id);
    if (!article || results.length >= MAX_KNOWLEDGE_RESULTS) continue;
    const context = getArticleContext(
      article,
      MAX_TOTAL_CONTEXT_CHARS - totalContextChars,
      question
    );
    if (!context) continue;

    results.push({
      id: article.id,
      title: article.title,
      authorName: article.authorName,
      sourceUrl: `/knowledge/${encodeURIComponent(article.id)}`,
      context,
    });
    totalContextChars += context.length;
    if (totalContextChars >= MAX_TOTAL_CONTEXT_CHARS) break;
  }
  return results;
}

export const globalSearch = async (term, viewerId) => {
  const [posts, discussions, knowledge, circles, users] = await Promise.all([
    query(
      `SELECT p.id::text AS "id",
              p.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              p.circle_id::text AS "circleId", c.name AS "circleName",
              p.title, p.body, p.image_url AS "imageUrl", p.tags, p.visibility,
              p.status, p.like_count AS "likeCount", p.created_at AS "createdAt",
              p.updated_at AS "updatedAt"
       FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN circles c ON c.id = p.circle_id
       WHERE p.status = 'published'
         AND (${containsTerm('p.title')} OR ${containsTerm('p.body')}
              OR ${containsTerm("array_to_string(p.tags, ' ')")})
         AND ${accessibleContentSql('p', 2)}
       ORDER BY p.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT d.id::text AS "id",
              d.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              d.circle_id::text AS "circleId", c.name AS "circleName",
              d.title, d.body, d.image_url AS "imageUrl", d.category, d.tags,
              d.visibility, d.status, d.votes, d.comments_count AS "commentsCount",
              d.created_at AS "createdAt", d.updated_at AS "updatedAt"
       FROM discussions d
       JOIN users u ON u.id = d.author_id
       LEFT JOIN circles c ON c.id = d.circle_id
       WHERE d.status NOT IN ('removed', 'closed')
         AND (${containsTerm('d.title')} OR ${containsTerm('d.body')}
              OR ${containsTerm("array_to_string(d.tags, ' ')")})
         AND ${accessibleContentSql('d', 2)}
       ORDER BY d.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT k.id::text AS "id",
              k.author_id::text AS "authorId", u.display_name AS "authorName",
              u.initials AS "authorInitials", u.avatar_color AS "authorColor",
              k.circle_id::text AS "circleId", c.name AS "circleName",
              k.title, k.subtitle, k.summary, k.body, k.cover_image AS "coverImage",
              k.category, k.tags, k.visibility, k.status, k.format,
              k.published_at AS "publishedAt", k.created_at AS "createdAt",
              k.updated_at AS "updatedAt"
       FROM knowledge_articles k
       JOIN users u ON u.id = k.author_id
       LEFT JOIN circles c ON c.id = k.circle_id
       WHERE k.status = 'published'
         AND (${containsTerm('k.title')} OR ${containsTerm('k.summary')}
              OR ${containsTerm('k.category')})
         AND ${accessibleContentSql('k', 2)}
       ORDER BY k.published_at DESC, k.created_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    query(
      `SELECT c.id::text AS "id", c.name, c.slug,
              c.description, c.icon, c.category, c.tags, c.avatar,
              c.cover_image AS "coverImage", c.visibility, c.status,
              c.members_count AS "membersCount", c.created_at AS "createdAt",
              c.updated_at AS "updatedAt"
       FROM circles c
       WHERE c.status = 'active'
         AND (${containsTerm('c.name')} OR ${containsTerm('c.description')})
         AND (
           c.visibility = 'public'
           OR EXISTS (
             SELECT 1 FROM circle_memberships cm
             WHERE cm.circle_id = c.id AND cm.user_id = $2 AND cm.status = 'active'
           )
           OR c.owner_id = $2
         )
       ORDER BY c.updated_at DESC
       LIMIT 6`,
      [term, viewerId]
    ),
    searchUsers({ searchText: term, viewerId, limit: 6, offset: 0 }),
  ]);

  return {
    posts: posts.rows,
    discussions: discussions.rows,
    knowledge: knowledge.rows,
    circles: circles.rows,
    users,
  };
};
