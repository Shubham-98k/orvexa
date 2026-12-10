import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const FeedLayoutContext = createContext({
  feedLayout: 'single',
  toggleFeedLayout: () => {},
  setFeedLayout: () => {},
});

export function FeedLayoutProvider({ children }) {
  const [feedLayout, setFeedLayout] = useState(() => {
    return localStorage.getItem('orvexa_feed_layout') === 'grid' ? 'grid' : 'single';
  });

  const toggleFeedLayout = useCallback(() => {
    setFeedLayout((prev) => {
      const next = prev === 'grid' ? 'single' : 'grid';
      localStorage.setItem('orvexa_feed_layout', next);
      return next;
    });
  }, []);

  return (
    <FeedLayoutContext.Provider value={{ feedLayout, toggleFeedLayout, setFeedLayout }}>
      {children}
    </FeedLayoutContext.Provider>
  );
}

export function useFeedLayout() {
  return useContext(FeedLayoutContext);
}

export default FeedLayoutContext;