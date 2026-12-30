import { validateFeedInteraction } from '../services/feedInteractionService.js';
import { createFeedInteraction } from '../repositories/feedInteractionRepo.js';

export const makeRecordFeedInteraction = (persist = createFeedInteraction) => async (req, res, next) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required.' });
  const interaction = validateFeedInteraction(req.body);
  if (!interaction) return res.status(400).json({ error: 'Invalid feed interaction.' });
  try {
    const result = await persist(req.user.id, interaction);
    if (!result.available) return res.status(404).json({ error: 'Feed item not found.' });
    return res.status(result.inserted ? 201 : 200).json({ recorded: result.inserted });
  } catch (error) {
    return next(error);
  }
};

export const recordFeedInteraction = makeRecordFeedInteraction();
