import { useCallback, useEffect, useState } from 'react';
import { Sparkles, UserPlus } from 'lucide-react';
import { apiGet, apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import Avatar from '../common/Avatar';

export default function PeopleSuggestionsSidebar() {
  const { user } = useAuth();

  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [followingIds, setFollowingIds] = useState([]);

  const fetchSuggestions = useCallback(async () => {
    if (!user?.id) {
      setSuggestions([]);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await apiGet('/users/suggestions?limit=5');
      setSuggestions(
        (response?.users || []).filter((person) => person.id !== user.id)
      );
    } catch (err) {
      setError(err.message || 'Unable to load suggestions.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  const handleFollow = async (personId) => {
    if (!user) return;

    setFollowingIds((previous) => [...previous, personId]);

    try {
      const response = await apiPost(`/users/${personId}/follow`);

      if (response?.isFollowing) {
        setSuggestions((previous) =>
          previous.filter((person) => person.id !== personId)
        );
      } else {
        setError('Follow was not confirmed. Please try again.');
      }
    } catch (err) {
      setError(err.message || 'Unable to follow this person.');
    } finally {
      setFollowingIds((previous) =>
        previous.filter((id) => id !== personId)
      );
    }
  };

  if (!user) return null;

  return (
    <aside
      className="people-suggestions-sidebar"
      aria-label="People suggestions"
    >
      <div className="people-suggestions-heading">
        <div className="flex items-center gap-2">
          <Sparkles size={17} />
          <h2>People you may know</h2>
        </div>
        <p>Find people with shared interests and connections.</p>
      </div>

      {loading ? (
        <p className="people-suggestions-message" role="status">
          Loading suggestions...
        </p>
      ) : error ? (
        <div className="people-suggestions-message" role="alert">
          <p>{error}</p>
          <button type="button" onClick={fetchSuggestions}>
            Retry
          </button>
        </div>
      ) : suggestions.length === 0 ? (
        <p className="people-suggestions-message">
          No new suggestions right now. Check back later!
        </p>
      ) : (
        <div className="people-suggestions-list">
          {suggestions.map((person) => (
            <article className="people-suggestion-item" key={person.id}>
              <div className="people-suggestion-person">
                <Avatar
                  src={person.avatar}
                  initials={
                    person.initials ||
                    person.displayName?.slice(0, 2) ||
                    'U'
                  }
                  color={person.avatarColor || 'purple'}
                  size="w-9 h-9 text-xs"
                />

                <div className="min-w-0">
                  <p className="people-suggestion-name">
                    {person.displayName || person.username}
                  </p>
                  <p className="people-suggestion-username">
                    @{person.username}
                  </p>
                </div>
              </div>

              {person.reason && (
                <p className="people-suggestion-reason">
                  {person.reason}
                </p>
              )}

              <button
                type="button"
                className="people-suggestion-follow"
                disabled={followingIds.includes(person.id)}
                onClick={() => handleFollow(person.id)}
              >
                <UserPlus size={14} />
                {followingIds.includes(person.id)
                  ? 'Following...'
                  : 'Follow'}
              </button>
            </article>
          ))}
        </div>
      )}
    </aside>
  );
}