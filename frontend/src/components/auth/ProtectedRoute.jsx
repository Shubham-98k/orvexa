import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import FeedSkeleton from '../discover/FeedSkeleton';

/**
 * Guard for routes that strictly require authenticated access (e.g. Activity, Messages, Library, Admin).
 * Public preview routes (Discover, Knowledge, Circles, People & Companies) are open to guests during preview.
 */
export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="lantern-feed mx-auto py-8 px-4">
        <div className="mb-8 h-9 w-40 rounded-xl lantern-skeleton" />
        <FeedSkeleton count={2} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
