import { useReaderBack } from '../hooks/usePageHistory';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import PostCard from '../components/discover/PostCard';
import { FeedLayoutProvider } from '../context/FeedLayoutContext';
import { apiGet } from '../api/client';

export default function PostReaderView() {
  const goBack = useReaderBack();
  const { postId } = useParams();
  const [detail, setDetail] = useState(null);
  useEffect(() => {
    let active = true;
    apiGet('/posts/' + postId)
      .then(data => { if (active) setDetail({ ...data, postId }); })
      .catch(() => { if (active) setDetail({ postId }); });
    return () => { active = false; };
  }, [postId]);

  return (
    <div className="lantern-feed mx-auto py-5 space-y-4">
      <button type="button" onClick={goBack} className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-ink)]">
        <ArrowLeft size={16} /> Back
      </button>
      {detail?.postId !== postId ? <p>Loading post…</p> : !detail.post ? (
        <p role="status">This post is no longer available.</p>
      ) : (
        <FeedLayoutProvider feedLayout="single">
          <PostCard key={postId} post={detail.post} initialReplies={detail.replies} initialCommentsOpen
            onPostUpdated={post => setDetail(prev => ({ ...prev, post }))}
            onPostDeleted={() => setDetail({ postId })} />
        </FeedLayoutProvider>
      )}
    </div>
  );
}
