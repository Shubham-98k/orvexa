import { getSavedContent, getSavedItems } from '../repositories/libraryRepo.js';

export const getLibrary = async (req, res, next) => {
  try {
    const type = typeof req.query.type === 'string' && req.query.type !== 'all'
      ? req.query.type
      : null;
    const savedItems = await getSavedItems(req.user.id, type);
    const itemTypes = ['post', 'discussion', 'knowledge'];

    const contentGroups = await Promise.all(
      itemTypes.map(async (itemType) => {
        const ids = savedItems
          .filter((item) => item.itemType === itemType)
          .map((item) => item.itemId);
        const content = await getSavedContent(itemType, ids, req.user.id);
        return [itemType, new Map(content.map((item) => [item.id, item]))];
      })
    );
    const contentByType = new Map(contentGroups);

    const items = savedItems
      .map((saved) => {
        const content = contentByType.get(saved.itemType)?.get(saved.itemId);
        if (!content) return null;

        return {
          id: saved.id,
          itemType: saved.itemType,
          itemId: saved.itemId,
          title: content.title || saved.title,
          description: content.body || content.summary || saved.description || '',
          author: content.authorName || saved.author,
          category: content.category || saved.category,
          metadata: saved.metadata,
          content,
          savedAt: saved.createdAt,
        };
      })
      .filter(Boolean);

    res.json({ items });
  } catch (err) {
    next(err);
  }
};
