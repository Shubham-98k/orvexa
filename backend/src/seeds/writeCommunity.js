import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { people } from './people.js';
import { circles, fieldNotes } from './circles.js';
import { exchanges } from './conversations.js';
import { photo } from './photos.js';

// Stable fixture IDs keep identity independent of editable names, passwords and titles.
// A collision on an ordinary username, email or slug never grants access to that row.
function idFor(key) {
  const hex = createHash('sha256').update('orvexa-local/' + key).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '5' + hex.slice(13, 16),
    'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

const originals = [
  ['shubham', 'Shubham Pal', 'admin'], ['jamie', 'Jamie Scott', 'moderator'],
  ['alicia', 'Alicia Lee'], ['devon', 'Devon Martinez'], ['sarah', 'Sarah Rodriguez'],
  ['chloe', 'Chloe Patel'], ['rahul', 'Rahul Mehta'],
];
export const originalNames = originals.map(([name]) => name);
export const demoUserIds = [
  ...people.map(person => idFor('user/' + person.key)),
  ...originalNames.map(name => idFor('original/' + name)),
];

const memberships = {
  'slow-frames': 'mira aditi ishaan zoya dhruv hana vivek mae nikhil kabir karan simran nina arun leela',
  'second-cup': 'kabir neil rohan simran leela vivek mira samir ananya omar jules aditi arun rhea nikhil zoya varun tara',
  'tiny-plots': 'leela tara simran rohan neil rhea kabir nina ananya mira samir',
  'quiet-pager': 'omar varun ishaan samir jules arun zoya mira leela neil nikhil dhruv',
  'type-and-place': 'hana nina jules zoya dhruv mira ananya samir omar vivek arun rhea karan',
  'long-way-home': 'vivek neil varun tara dhruv zoya hana mira leela aditi arun mae ishaan nikhil kabir',
  'pencil-margins': 'ananya mae nina jules leela aditi hana neil omar kabir rhea arun mira rohan',
  'room-tone': 'nikhil karan mae arun ishaan mira dhruv aditi vivek ananya',
  'repair-bench': 'rhea samir karan nina simran dhruv arun neil kabir hana rohan varun',
  'across-the-clock': 'arun ishaan mae omar nikhil jules mira hana varun kabir',
};
const directChats = [
  ['mira', 'aditi', 'Are you printing tonight?', 'Yes, booked the small enlarger till eight.', 'Could you save me a few strips of the matte paper?', 'Already cut a sheet in half. It’s in the top drawer.'],
  ['kabir', 'mira', 'The window seats are free if you still need a location.', 'Is the light still good around three?', 'A little earlier now. Come at two and I’ll keep the corner clear.', 'Bringing the small camera. See you then!'],
  ['leela', 'kabir', 'Do you still have those empty flour tubs?', 'Three clean ones by the back door. How many do you want?', 'Two for the basil. I’ll bring a jar of pesto.', 'Deal. I’ve got warm bread.'],
  ['mira', 'leela', 'Can I photograph the seed swap for the little paper?', 'Yes! I’ll put a sign on the table and ask people first.', 'Lovely. I mostly want close-ups of the labels.'],
  ['neil', 'vivek', 'The footbridge is open again.', 'Even the lift?', 'Yes. I took the trolley across this morning.'],
  ['samir', 'rhea', 'I found the flat file you asked for.', 'The one with the short handle?', 'That’s it. Left it in your tray.'],
  ['nikhil', 'mae', 'How much room do we have for the station piece?', 'Three minutes including the introduction.', 'Perfect. Keeping the suitcase sound at the end.'],
  ['arun', 'omar', 'Could we borrow the incident template?', 'Of course. I’ll remove the venue names first.', 'Thank you. We have a handover rehearsal on Friday.'],
  ['hana', 'nina', 'Can we walk through the west entrance tomorrow?', 'Morning only. The painters arrive after lunch.', 'Ten by the ticket desk?','See you there.'],
  ['ananya', 'jules', 'I found the other translation!', 'I can pick it up on the way home.', 'It’s under your name at the desk.'],
  ['dhruv', 'zoya', 'Are you taking the bikes on Sunday?', 'Yes, meeting outside the bakery.', 'I’ll bring the pannier for the prints.'],
  ['simran', 'rohan', 'Do you want the last box of tomatoes?', 'Yes please. Doing a soup test tonight.', 'They’re ripe. Bring the big bag.'],
  ['varun', 'ishaan', 'Can you check the new receipt on the old phone?', 'It opens fine. The code is a bit small.', 'Changed the padding. Could you try once more?', 'Scanned first time.'],
  ['karan', 'nikhil', 'We have the hall until six.', 'I can get there at five with the stands.', 'That gives us time to check both mics.'],
  ['tara', 'leela', 'Do you still have the old light map?', 'Found it in the seed tin. Want to compare?', 'Yes. The tree outside is in leaf again.'],
];

function blocks(text) {
  return text.split(/\n+/).map((line, i) => ({
    id: 'block-' + i, type: line.startsWith('## ') ? 'heading2' : line.startsWith('> ') ? 'quote' : 'paragraph',
    content: line.replace(/^(##|>) /, ''), data: {},
  }));
}

const snapshot = user => ({
  author_id: user.id, author_name: user.display_name, author_initials: user.initials, author_color: user.avatar_color,
});
const days = n => n * 1440;

// Called only inside the verified, advisory-locked local transaction in seedSql.js.
export async function writeCommunity(client, password) {
  const { rows: [{ now }] } = await client.query('SELECT now() AS now');
  const ago = minutes => new Date(now.getTime() - minutes * 60000);
  const times = age => ({ created_at: ago(age), updated_at: ago(age) });
  const added = {};
  // Identifiers come exclusively from the fixed fixture definitions below.
  // Values, including every string of editorial content, travel as pg parameters.
  async function insert(table, row, once = false) {
    const columns = Object.keys(row);
    const values = Object.values(row);
    const result = await client.query(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => '$' + (i + 1)).join(', ')})
       ${once ? 'ON CONFLICT (id) DO NOTHING' : ''}`, values);
    if (result.rowCount) added[table] = (added[table] || 0) + result.rowCount;
    return result.rowCount > 0;
  }

  const users = new Map();
  const accounts = [];
  const fresh = new Set();
  const joined = new Map();
  let secret;
  async function passwordHash() {
    secret ??= password();
    if (Buffer.byteLength(secret) < 8 || Buffer.byteLength(secret) > 72) {
      throw new Error('Use a local demo password of 8 to 72 bytes.');
    }
    return bcrypt.hash(secret, 10);
  }

  for (const [username, display_name, platform_role = 'user'] of originals) {
    const email = username + '@orvexa.io';
    const id = idFor('original/' + username);
    const existing = await client.query(
      'SELECT 1 FROM users WHERE id = $1 OR lower(username) = $2 OR lower(email) = $3', [id, username, email]);
    if (existing.rowCount) continue;
    await insert('users', {
      id, username, email, display_name, platform_role, password_hash: await passwordHash(),
      initials: display_name.split(' ').map(word => word[0]).join(''),
    });
    accounts.push({ username, role: platform_role, created: true });
  }

  for (const [i, person] of people.entries()) {
    const { key, name, role, headline, bio, portrait } = person;
    const id = idFor('user/' + key);
    const { rows: [existing] } = await client.query(
      'SELECT id, username, display_name, initials, avatar_color, platform_role FROM users WHERE id = $1', [id]);
    const signup = days(person.joinedDays) + i * 17;
    joined.set(id, signup);
    let user = existing;
    if (!user) {
      const base = key + '_' + name.split(' ').at(-1).toLowerCase().replace(/[^a-z]/g, '');
      let username = base;
      for (let n = 2; (await client.query(
        'SELECT 1 FROM users WHERE lower(username) = $1 OR lower(email) = $2',
        [username, username + '@orvexa.test'])).rowCount; n++) username = base + '_' + n;
      user = { id, username, display_name: name, initials: name.split(' ').map(s => s[0]).join(''),
        avatar_color: ['purple', 'blue', 'pink', 'green', 'gold', 'dark'][i % 6], platform_role: role };
      await insert('users', {
        ...user, email: username + '@orvexa.test', password_hash: await passwordHash(),
        headline, bio, avatar: photo(portrait, true), email_verified_at: ago(signup),
        interests: circles.filter(c => memberships[c.slug].split(' ').includes(key)).map(c => c.tags[0]),
        ...times(signup),
      });
      fresh.add(id);
    }
    users.set(key, user);
    accounts.push({ username: user.username, role: user.platform_role, created: !existing });
  }
  const roster = [...users.values()];

  async function notify(actor, recipient, type, action, item, age, comment = null) {
    if (actor.id === recipient.id) return;
    await insert('notifications', {
      actor_id: actor.id, recipient_id: recipient.id, actor_name: actor.display_name,
      actor_initials: actor.initials, actor_color: actor.avatar_color, type,
      title: actor.display_name + ' ' + action, message: comment?.body || item.title || '',
      target_type: item.type, target_id: item.id, comment_id: comment?.id ?? null,
      time_text: '', is_read: age > days(2), ...times(age),
    });
  }

  // Only new accounts initiate follows. Re-running after an unfollow leaves it alone.
  for (const [i, user] of roster.entries()) {
    if (!fresh.has(user.id)) continue;
    for (let j = 1; j <= 4 + (i * 7) % 11; j++) {
      const target = roster[(i + j * 5) % roster.length];
      const age = 38 + ((i * 577 + j * 2573) % (Math.min(days(36), joined.get(user.id), joined.get(target.id)) - 60));
      await insert('user_followers', { follower_id: user.id, following_id: target.id, created_at: ago(age) });
      await notify(user, target, 'follow', 'started following you', { type: 'user', id: user.id }, age);
    }
    for (const name of ['Try this weekend', 'For the next meeting', 'Keep for reference']) {
      await insert('library_collections', { id: idFor(user.id + name), user_id: user.id, name, ...times(Math.min(days(42) + i, joined.get(user.id) - 1)) });
    }
  }

  async function chat(members, lines, age, circleId = null) {
    const id = idFor('chat/' + (circleId || members.map(m => m.id).join('/')));
    const start = circleId ? days(43) : age + 720;
    const created = await insert('conversations', { id, type: circleId ? 'circle_group' : 'direct',
      created_by: members[0].id, circle_id: circleId, ...times(start) }, true);
    if (!created) return;
    const last = lines.length - 1;
    const messages = lines.map((body, i) => {
      const sender = members[i % (circleId ? 3 : 2)];
      return { id: idFor(id + '/' + i), conversation_id: id, sender_id: sender.id,
        sender_name: sender.display_name, body, ...times(age + (last - i) * (4 + last - i)) };
    });
    for (const [i, member] of members.entries()) {
      const unread = age < 720 && messages[last].sender_id !== member.id && i % 3 !== 2;
      const read = messages[unread ? last - 1 : last].created_at;
      await insert('conversation_participants', { conversation_id: id, user_id: member.id,
        joined_at: ago(start), last_read_at: read });

    }
    for (const message of messages) {
      await insert('messages', message);
      await client.query(`INSERT INTO message_reads (message_id, user_id, read_at)
        SELECT $1, user_id, greatest(last_read_at, $3) FROM conversation_participants
        WHERE conversation_id = $2 AND (last_read_at >= $3 OR user_id = $4)`,
      [message.id, id, message.created_at, message.sender_id]);
    }
    const end = messages[last];
    await client.query(`UPDATE conversations SET last_message_id = $2, last_message = $3,
      last_message_sender_id = $4, last_message_at = $5, updated_at = $5 WHERE id = $1`,
    [id, end.id, end.body, end.sender_id, end.created_at]);
    if (circleId) await client.query('UPDATE circles SET group_conversation_id = $1 WHERE id = $2', [id, circleId]);
  }
  for (const [i, [a, b, ...lines]] of directChats.entries()) {
    if (fresh.has(users.get(a).id) || fresh.has(users.get(b).id)) {
      await chat([users.get(a), users.get(b)], lines, 9 + i * i * 19);
    }
  }

  const introductions = [
    ['diya', 'mira', 'Would it be okay if I bring sketches to the walk?', 'Of course. I’ll bring some clips for your pages.'],
    ['aman', 'kabir', 'What time does the first batch come out?', 'Half past six. I’ll set aside a loaf.'],
    ['kavya', 'nikhil', 'Is there room for a short ferry recording on Sunday?', 'Yes, send me a minute and a line to introduce it.'],
    ['dev', 'rhea', 'How do I get a place at the next repair table?', 'Bring the drawer along at ten. We can look at it together.'],
  ];
  for (const [a, b, ...lines] of introductions) {
    if (fresh.has(users.get(a).id)) await chat([users.get(a), users.get(b)], lines, 135);
  }

  const followups = [];
  const newItems = { post: [], discussion: [], knowledge: [] };
  for (const [i, circle] of circles.entries()) {
    const { slug, name, description, category, icon, tags, topic } = circle;
    const circleId = idFor('circle/' + slug);
    const members = memberships[slug].split(' ').map(key => users.get(key));
    const [owner] = members;
    const visibility = circle.private ? 'circle' : 'public';
    const { rows: [existing] } = await client.query('SELECT id, name FROM circles WHERE id = $1', [circleId]);
    let circleName = existing?.name;
    if (!existing) {
      let suffix = '';
      for (let n = 2; (await client.query('SELECT 1 FROM circles WHERE slug = $1 OR name = $2',
        [slug + suffix, name + suffix])).rowCount; n++) suffix = '-' + n;
      circleName = name + suffix;
      await insert('circles', {
        id: circleId, name: circleName, slug: slug + suffix, owner_id: owner.id, category, description, icon, tags,
        avatar: photo(circle.posts[0].image), cover_image: photo(circle.cover),
        visibility: circle.private ? 'private' : 'public', join_policy: circle.private ? 'approval_required' : 'open',
        rules: [circle.rule, 'Give specific, kind feedback. Credit the people whose work you share.'],
        welcome_message: circle.announcement[1], community_guidelines: circle.rule, ...times(days(43) + 500 + i * 41),
      });
      for (const [j, member] of members.entries()) {
        const age = days(43) + 300 - j * 13;
        await insert('circle_memberships', { circle_id: circleId, user_id: member.id, joined_at: ago(age),
          role: ['owner', 'admin', 'moderator'][j] ?? 'member', ...times(age) });
      }
      if (circle.private) {
        await insert('circle_memberships', { circle_id: circleId, user_id: users.get('rhea').id, status: 'pending', ...times(70) });
        const invitee = users.get('leela');
        await insert('circle_memberships', { circle_id: circleId, user_id: invitee.id,
          status: 'invited', invited_by: owner.id, ...times(95) });
        await notify(owner, invitee, 'circle_join', 'invited you to join ' + name, { type: 'circle', id: circleId }, 95);
        await insert('circle_invitations', { circle_id: circleId, inviter_id: owner.id,
          invitee_id: users.get('leela').id, expires_at: ago(-days(6)), ...times(95) });
      }
      await client.query(`UPDATE circles SET members_count = (SELECT count(*) FROM circle_memberships
        WHERE circle_id = $1 AND status = 'active') WHERE id = $1`, [circleId]);
      await insert('circle_announcements', { circle_id: circleId, author_id: owner.id,
        title: circle.announcement[0], body: circle.announcement[1], pinned: true, ...times(120 + i * 173) });
      await chat(members, circle.chat, 18 + i * 51, circleId);
    }

    const rootPost = idFor(slug + '/post/0');
    const rootTalk = idFor(slug + '/discussion/0');
    const common = { circle_id: circleId, visibility, tags };
    const originalReplies = [];
    // Ages are minutes before the transaction clock. Every child is younger than its parent.
    const [by, ageMinutes, picture, title, text, ...comments] = fieldNotes[slug];
    const note = { by, image: picture, title, body: text, comments };
    const schedule = [
      ['post', [...circle.posts, note], [days(34) + i * 473, days(16) + i * 337, 110 + i * 431, days(4) + i * 267, 21 + i * 73, ageMinutes]],
      ['discussion', circle.talks, [days(26) + i * 571, days(2) + i * 303, 47 + i * 119]],
      ['knowledge', circle.articles, [days(8) + i * 511, 63 + i * 167]],
    ];
    for (const [type, items, ages] of schedule) {
      for (const [j, entry] of items.entries()) {
        const id = idFor(slug + '/' + type + '/' + (entry.by || j));
        const isPost = type === 'post';
        const isTalk = type === 'discussion';
        const table = isPost ? 'posts' : isTalk ? 'discussions' : 'knowledge_articles';
        const [commentTable, key, parentKey, likesTable] = {
          post: ['post_replies', 'post_id', 'parent_reply_id', 'post_reply_likes'],
          discussion: ['discussion_contributions', 'discussion_id', 'parent_contribution_id'],
          knowledge: ['knowledge_comments', 'article_id', 'parent_comment_id', 'knowledge_comment_likes'],
        }[type];
        const index = j === 0 ? 0 : isPost ? [0, 1, 2, 3, i % 2 ? 4 : 0][j] : isTalk ? j + 1 : 1;
        const author = entry.by ? users.get(entry.by) : members[index];
        const others = members.filter(m => m.id !== author.id);
        const age = ages[j];
        const item = { type, id, title: entry.title };
        const location = entry.by ? { visibility: 'public', tags } : common;
        const row = { ...location, id, ...snapshot(author), title: entry.title, ...times(age) };
        const image = entry.image ? photo(entry.image) : '';
        const number = i * 11 + j + (isPost ? 0 : isTalk ? 6 : 9);
        const existingRoot = (await client.query(
          `SELECT * FROM ${table} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
        if (number % 11 !== 0) {
          followups.push({ id, entry, author, others, age, type, item, table, existingRoot,
            commentTable, key, parentKey, number, circleId, visibility: row.visibility,
            lines: exchanges[slug][number % 11 - 1].split('|') });
        }
        if (existingRoot) continue;
        if (isPost) {
          await insert(table, { ...row, body: entry.body, image_url: image, circle_name: entry.by ? null : circleName });
        } else if (isTalk) {
          await insert(table, { ...row, body: entry.body, image_url: image, category: topic,
            origin_post_id: j ? null : rootPost,
            origin_metadata: j ? null : { postId: rootPost, authorName: owner.display_name, createdAt: ago(schedule[0][2][0]) } });
          if (j === 0 && originalReplies.length) {
            await client.query(`UPDATE posts SET converted_to_discussion_id = $2, converted_at = $3
              WHERE id = $1 AND converted_to_discussion_id IS NULL`, [rootPost, id, ago(age)]);
            for (const reply of originalReplies) {
              const contribution = idFor('moved/' + reply.id);
              await insert('discussion_contributions', {
                id: contribution, discussion_id: id, ...snapshot(reply.actor), body: reply.body,
                parent_contribution_id: reply.parent ? idFor('moved/' + reply.parent) : null,
                depth: reply.parent ? 1 : 0, origin_post_reply_id: reply.id, is_migrated_from_post: true, ...times(reply.age),
              });
              await client.query('UPDATE post_replies SET migrated_to_contribution_id = $2 WHERE id = $1', [reply.id, contribution]);
            }
          }
        } else {
          const body = blocks(entry.body);
          const content = body.map(block => block.content).join('\n\n');
          const minutes = Math.max(1, Math.ceil((content + ' ' + entry.summary).trim().split(/\s+/).length / 200));
          const credits = j ? [] : (await client.query(`SELECT id, author_name, body FROM discussion_contributions
            WHERE discussion_id = $1 AND status = 'active' AND created_at <= $2
            ORDER BY votes DESC, created_at LIMIT 5`, [rootTalk, ago(age)])).rows;
          const references = JSON.stringify(credits.map(c => ({
            sourceType: 'discussionContribution', sourceId: c.id, authorName: c.author_name, quoteText: c.body,
          })));
          await insert(table, { ...row, body: JSON.stringify(body), content, cover_image: image,
            format: entry.format, topics: tags, category: topic, summary: entry.summary, published_at: ago(age),
            reading_time_minutes: minutes, read_time: minutes + ' min read',
            origin_type: j ? 'independent' : 'discussion', origin_discussion_id: j ? null : rootTalk,
            origin_circle_id: circleId, source: j ? 'Independent article' : circle.talks[0].title,
            source_references: references, contributors_credited: [...new Set(credits.map(c => c.author_name))], version: j ? 1 : 2 });
          await insert('knowledge_versions', { article_id: id, author_id: author.id, title: entry.title,
            version_number: j ? 1 : 2, body: JSON.stringify(body), summary: entry.summary, source_references: references,
            is_published_snapshot: true, change_summary: 'Published version checkpoint', created_at: ago(age) });
          if (j === 0) {
            await insert('knowledge_versions', { article_id: id, author_id: author.id, title: entry.title,
              version_number: 1, body: JSON.stringify(body.slice(0, -1)), summary: entry.summary,
              change_summary: 'First draft from the group discussion', created_at: ago(age + 180) });
          }
        }
        newItems[type].push(id);
        if (entry.by && fresh.has(author.id) && joined.get(author.id) < days(30)) {
          await client.query('UPDATE users SET pinned_post = $1 WHERE id = $2', [id, author.id]);
        }
        if (j === 0 && !existing) {
          await insert('circle_featured_content', { circle_id: circleId, content_type: type, content_id: id,
            featured_by: owner.id, ...times(age - 90) });
          if (isTalk && fresh.has(owner.id)) {
            await client.query('UPDATE users SET pinned_discussion = $1 WHERE id = $2', [id, owner.id]);
          }
        }

        let parent;
        for (const [k, line] of entry.comments.entries()) {
          const nested = line.startsWith('> ');
          const actor = nested ? author : others[(number + k * 3) % others.length];
          const body = line.replace(/^> /, '');
          const commentId = idFor(id + '/reply/' + k);
          const when = age - Math.floor(Math.min(age, days(2)) * (k + 1) / (entry.comments.length + 2));
          const comment = { id: commentId, actor, body, age: when, parent: nested ? parent.id : null };
          await insert(commentTable, {
            id: commentId, [key]: id, [parentKey]: comment.parent, body,
            ...(isTalk ? { depth: nested ? 1 : 0 } : {}),
            ...(type === 'knowledge' ? { author_id: actor.id, created_at: ago(when) } : { ...snapshot(actor), ...times(when) }),
          });
          if (isPost && j === 0) originalReplies.push(comment);
          await notify(actor, nested ? parent.actor : author, isTalk ? 'contribution' : 'comment',
            nested ? 'replied to your comment' : 'commented on your ' + (type === 'knowledge' ? 'article' : type),
            item, when, comment);
          if (!nested) parent = comment;
          if (likesTable) {
            for (const liker of members.filter(m => m.id !== actor.id).slice(0, (number + k) % 4)) {
              await insert(likesTable, { comment_id: commentId, user_id: liker.id });
            }
          }
          if (isTalk && !nested) {
            for (const voter of members.filter(m => m.id !== actor.id).slice(0, 1 + (number + k) % 4)) {
              await insert('discussion_contribution_votes', { user_id: voter.id,
                contribution_id: commentId, created_at: ago(when - 2) });
            }
            if (k === 0 && j === 0) {
              await client.query('UPDATE discussions SET pinned_contribution_id = $2 WHERE id = $1', [id, commentId]);
            }
          }
        }

        const [reactions, foreignKey, verb] = {
          post: ['post_likes', 'post_id', 'liked your post'],
          discussion: ['discussion_votes', 'discussion_id', 'upvoted your discussion'],
          knowledge: ['knowledge_helpful_votes', 'article_id', 'found your article helpful'],
        }[type];
        const count = 1 + ((number * 7 + i) % others.length);
        for (let k = 0; k < count; k++) {
          const actor = others[(k + j) % others.length];
          const when = age - 1 - Math.floor(Math.min(age - 2, days(3)) * (k + 1) / (count + 1));
          const down = isTalk && k === 4 && i % 2 === 0;
          await insert(reactions, { [foreignKey]: id, user_id: actor.id, created_at: ago(when),
            ...(isTalk ? { direction: down ? -1 : 1 } : {}) });
          if (!down) await notify(actor, author, isTalk ? 'upvote' : 'like', verb, item, when);
        }
        const readers = others.filter((_, k) => (number + k) % 4 === 0);
        // Recent signups discover public posts before joining any circles.
        if (!circle.private && j > 0) {
          const newcomer = roster.at(-1 - (number % 4));
          if (newcomer.id !== author.id && joined.get(newcomer.id) > age) readers.push(newcomer);
        }
        for (const [k, reader] of readers.entries()) {
          const savedId = idFor(id + '/save/' + reader.id);
          const when = age - 5 - k;
          await insert('saves', { id: savedId, user_id: reader.id, item_type: type, item_id: id,
            title: entry.title, description: entry.summary || entry.body, author: author.display_name, category: topic,
            reading_status: ['Unread', 'Reading', 'Completed'][(k + number) % 3],
            personal_note: k === 0 ? (isTalk ? 'Ask the group about this at our next meeting.'
              : isPost ? 'Come back to the replies this weekend.' : 'Try this with a friend and compare notes.') : '', ...times(when) });
          const name = isPost ? 'Try this weekend' : isTalk ? 'For the next meeting' : 'Keep for reference';
          await client.query(`INSERT INTO library_collection_items (collection_id, saved_item_id, created_at)
            SELECT id, $2, $3 FROM library_collections WHERE id = $1 AND user_id = $4`,
          [idFor(reader.id + name), savedId, ago(when), reader.id]);
        }
      }
    }
    if (!existing) {
      await insert('knowledge_drafts', { author_id: owner.id, ...common, title: circle.announcement[0],
        summary: circle.announcement[1], category: topic, cover_image: photo(circle.cover),
        body: JSON.stringify(blocks(circle.announcement[1] + '\n## What we learned\nCollect notes from the group here.')),
        ...times(56 + i * 62) });
      await insert('user_content_drafts', { author_id: owner.id, ...common, content_type: i % 2 ? 'discussion' : 'post',
        title: 'Next week at ' + name, body: circle.chat[0], category: topic, ...times(220 + i * 47) });
    }
  }

  // This pass also upgrades already-seeded databases. Never replay a thread after
  // a member edits it or removes a reply. Only touch unmodified, open demo roots.
  for (const thread of followups) {
    const { id, entry, author, others, age, type, item, table, existingRoot: root,
      commentTable, key, parentKey, number, circleId, visibility, lines } = thread;
    const firstId = idFor(id + '/exchange/0');
    if (root) {
      if (root.author_id !== author.id || root.title !== entry.title ||
          (type === 'knowledge' ? root.content !== entry.body && root.content !== blocks(entry.body).map(b => b.content).join('\n\n') : root.body !== entry.body) ||
          root.circle_id !== (entry.by ? null : circleId) || root.visibility !== visibility ||
          root.status !== (type === 'discussion' ? 'open' : 'published') ||
          root.converted_to_discussion_id || root.is_locked) continue;
      if ((await client.query(`SELECT 1 FROM ${commentTable} WHERE id = $1`, [firstId])).rowCount) continue;
      if (!entry.by) {
        const active = await client.query(`SELECT count(*)::int AS total FROM circle_memberships m
          JOIN circles c ON c.id = m.circle_id WHERE m.circle_id = $1 AND m.status = 'active'
          AND c.status = 'active' AND m.user_id = ANY($2::uuid[])`, [circleId, [author, ...others].map(u => u.id)]);
        if (active.rows[0].total !== others.length + 1) continue;
      }
    }
    const start = Math.min(age * 0.65, 15 + (number * 173) % 3600);
    const speaker = offset => others[(number + offset) % others.length];
    const speakers = [speaker(0), author, speaker(1), speaker(0), speaker(2), author];
    let parent = null;
    for (const [depth, body] of lines.entries()) {
      const actor = speakers[depth];
      const when = Math.ceil(start * (1 - depth / (lines.length + 1)));
      const commentId = idFor(id + '/exchange/' + depth);
      await insert(commentTable, { id: commentId, [key]: id, [parentKey]: parent?.id ?? null, body,
        ...(type === 'discussion' ? { depth } : {}),
        ...(type === 'knowledge' ? { author_id: actor.id, created_at: ago(when) } : { ...snapshot(actor), ...times(when) }),
      });
      const comment = { id: commentId, body };
      await notify(actor, parent?.actor ?? author, type === 'discussion' ? 'contribution' : 'comment',
        parent ? 'replied to your comment' : 'commented on your ' + (type === 'knowledge' ? 'article' : type),
        item, when, comment);
      parent = { id: commentId, actor };
    }
    if (root && type !== 'knowledge') {
      const counts = type === 'post'
        ? 'comment_count = (SELECT count(*) FROM post_replies WHERE post_id = $1)'
        : `comments_count = (SELECT count(*) FROM discussion_contributions WHERE discussion_id = $1 AND status = 'active'),
           contributors_count = (SELECT count(DISTINCT author_id) FROM discussion_contributions WHERE discussion_id = $1 AND status = 'active')`;
      await client.query(`UPDATE ${table} SET ${counts} WHERE id = $1`, [id]);
    }
  }

  // Small, self-contained moderation exercises. Nobody outside the demo cast is involved.
  const author = users.get('dev');
  if (fresh.has(author.id)) {
    const removed = idFor('repair-class');
    const reason = 'The listing looked like a paid promotion. Please clarify who runs the class.';
    const moderator = users.get('leela');
    await insert('posts', { id: removed, ...snapshot(author), status: 'removed', title: 'Saturday desk repair class',
      body: 'A second table is available at the community hall. Bring a drawer and a pencil. Free entry.', ...times(1100) });
    await insert('reports', { reporter_id: users.get('samir').id, target_type: 'post', target_id: removed,
      reason: 'Spam or misleading content', details: 'Is this a commercial workshop?', status: 'actioned',
      action_taken: 'remove_content', moderator_id: moderator.id, ...times(980), updated_at: ago(870) });
    await insert('audit_logs', { actor_id: moderator.id, actor_name: moderator.display_name, actor_role: moderator.platform_role,
      action: 'remove_content', target_type: 'post', target_id: removed, reason, created_at: ago(870) });
    await insert('notifications', { recipient_id: author.id, actor_id: moderator.id, type: 'moderation', title: 'Post removed',
      target_type: 'post', target_id: removed, reason, message: reason, time_text: '', ...times(870) });
    await insert('content_appeals', { user_id: author.id, content_type: 'post', content_id: removed,
      original_status: 'published', decision_reason: reason, appeal_reason: 'This is our free volunteer class at the hall. I can add the library name.',
      submitted_at: ago(600), ...times(600) });
  }
  if (fresh.has(users.get('mira').id)) {
    await insert('reports', { reporter_id: users.get('mira').id, target_type: 'post',
      target_id: idFor('slow-frames/post/diya'), reason: 'Other', details: 'Please check the image credit before we include this in the print swap.', ...times(11) });
    await insert('reports', { reporter_id: users.get('aditi').id, circle_id: idFor('circle/slow-frames'),
      target_type: 'discussion', target_id: idFor('slow-frames/discussion/2'), reason: 'Other',
      details: 'Could we review the proposed handout against our portrait consent rule?', ...times(24) });
  }
  if (fresh.size) {
    await client.query(`UPDATE users u SET last_active_at = greatest(u.created_at,
      (SELECT max(created_at) FROM messages WHERE sender_id = u.id),
      (SELECT max(created_at) FROM posts WHERE author_id = u.id),
      (SELECT max(created_at) FROM post_replies WHERE author_id = u.id),
      (SELECT max(created_at) FROM discussions WHERE author_id = u.id),
      (SELECT max(created_at) FROM discussion_contributions WHERE author_id = u.id),
      (SELECT max(created_at) FROM knowledge_articles WHERE author_id = u.id),
      (SELECT max(created_at) FROM knowledge_comments WHERE author_id = u.id),
      (SELECT max(created_at) FROM saves WHERE user_id = u.id),
      (SELECT max(created_at) FROM notifications WHERE actor_id = u.id))
      WHERE u.id = ANY($1::uuid[])`, [[...fresh]]);
  }
  await reconcile(client, newItems);
  return { added, accounts };
}

// Only refresh records created by this transaction. The follow trigger maintains both user totals.
async function reconcile(client, items) {
  if (items.post.length) await client.query(`UPDATE posts p SET
    like_count = (SELECT count(*) FROM post_likes WHERE post_id = p.id),
    comment_count = (SELECT count(*) FROM post_replies WHERE post_id = p.id),
    save_count = (SELECT count(*) FROM saves WHERE item_type = 'post' AND item_id = p.id)
    WHERE p.id = ANY($1::uuid[])`, [items.post]);
  if (items.discussion.length) {
    await client.query(`UPDATE discussions d SET
      votes = (SELECT coalesce(sum(direction), 0) FROM discussion_votes WHERE discussion_id = d.id),
      comments_count = (SELECT count(*) FROM discussion_contributions WHERE discussion_id = d.id AND status = 'active'),
      contributors_count = (SELECT count(DISTINCT author_id) FROM discussion_contributions WHERE discussion_id = d.id AND status = 'active')
      WHERE d.id = ANY($1::uuid[])`, [items.discussion]);
    await client.query(`UPDATE discussion_contributions c SET votes =
      (SELECT coalesce(sum(direction), 0) FROM discussion_contribution_votes WHERE contribution_id = c.id)
      WHERE c.discussion_id = ANY($1::uuid[])`, [items.discussion]);
  }
  if (items.knowledge.length) await client.query(`UPDATE knowledge_articles a SET
    helpful_votes = (SELECT count(*) FROM knowledge_helpful_votes WHERE article_id = a.id),
    save_count = (SELECT count(*) FROM saves WHERE item_type = 'knowledge' AND item_id = a.id)
    WHERE a.id = ANY($1::uuid[])`, [items.knowledge]);
}
