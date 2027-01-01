export function mergePostResponse(post, response) {
  const merged = { ...post };
  const media = new Set(['imageUrl', 'images', 'photos', 'photoUrl', 'media', 'caption', 'captions']);
  for (const [key, value] of Object.entries(response || {})) {
    if (value === undefined || (value === null && media.has(key) && merged[key] != null)) continue;
    merged[key] = value;
  }
  return merged;
}

export function preparePostEdit(title, body) {
  if (typeof body !== 'string' || !body.trim()) {
    return { error: 'Post body cannot be blank.' };
  }
  return { payload: { title: (title || '').trim(), body: body.trim() } };
}

export function postEditPresentation(layout) {
  return layout === 'grid' ? 'modal' : 'inline';
}

export async function submitPostEdit(payload, request) {
  const response = await request(payload);
  if (!response?.post) throw new Error('Could not confirm the edit. Please try again.');
  return response.post;
}

export function createPostActionRunner() {
  const pending = new Set();
  return async function run(action, { confirmed, request, onPending, onSuccess, onError }) {
    if (pending.has(action)) return;
    pending.add(action);
    const label = action === 'like' ? (confirmed ? 'Unlike' : 'Like') : (confirmed ? 'Unsave' : 'Save');
    onPending(true);
    onError(null);
    try {
      const result = await request();
      const value = action === 'like' ? (result.hasLiked ?? result.isLiked) : result.saved;
      if (typeof value !== 'boolean') throw new Error('Missing confirmation');
      onSuccess(result, value, value && !confirmed);
    } catch (err) {
      const fallback = `Could not ${label.toLowerCase()}. Please try again.`;
      const message = err?.status === 401
        ? 'Please log in to continue.'
        : err?.status && err?.message
          ? err.message
          : fallback;
      onError(message);
    } finally {
      pending.delete(action);
      onPending(false);
    }
  };
}
