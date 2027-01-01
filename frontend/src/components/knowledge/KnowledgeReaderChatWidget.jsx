import { useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, RotateCcw, Send, X } from 'lucide-react';
import { apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import {
  createReaderChatState,
  getRecentReaderConversation,
  readerChatReducer,
} from './readerChatState';

const isValidResponse = (response) => (
  response
  && ['answered', 'no_sources', 'clarification_needed'].includes(response.status)
  && typeof response.answer === 'string'
  && response.answer.trim()
  && Array.isArray(response.sources)
  && response.sources.every((source) => (
    source
    && typeof source.articleId === 'string'
    && typeof source.title === 'string'
    && typeof source.authorName === 'string'
    && typeof source.url === 'string'
    && source.url.startsWith('/knowledge/')
    && !source.url.startsWith('//')
  ))
);

const renderInlineMarkdown = (text) => {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_)/g);
  return tokens.map((token, index) => {
    if (token.startsWith('`') && token.endsWith('`')) {
      return <code key={index} className="rounded bg-black/5 px-1 dark:bg-white/10">{token.slice(1, -1)}</code>;
    }
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    return token;
  });
};

const renderMarkdown = (text) => text.split(/\n{2,}/).filter((block) => block.trim()).map((block, index) => {
  const trimmedBlock = block.trim();
  const codeBlock = trimmedBlock.match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  if (codeBlock) {
    return (
      <pre key={index} className="overflow-x-auto rounded-lg bg-black/5 p-2 dark:bg-white/10">
        <code>{codeBlock[1]}</code>
      </pre>
    );
  }

  const heading = trimmedBlock.match(/^#{1,3}\s+(.+)$/);
  if (heading) {
    return <h3 key={index} className="font-bold">{renderInlineMarkdown(heading[1])}</h3>;
  }

  const lines = trimmedBlock.split('\n');
  if (lines.every((line) => /^\s*[-*+]\s+/.test(line))) {
    return (
      <ul key={index} className="list-disc space-y-1 pl-5">
        {lines.map((line, lineIndex) => (
          <li key={lineIndex}>{renderInlineMarkdown(line.replace(/^\s*[-*+]\s+/, ''))}</li>
        ))}
      </ul>
    );
  }
  if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
    return (
      <ol key={index} className="list-decimal space-y-1 pl-5">
        {lines.map((line, lineIndex) => (
          <li key={lineIndex}>{renderInlineMarkdown(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>
        ))}
      </ol>
    );
  }
  if (lines.every((line) => /^\s*>\s?/.test(line))) {
    return (
      <blockquote key={index} className="border-l-2 border-[#aab5f4] pl-3">
        {lines.map((line, lineIndex) => (
          <span key={lineIndex}>
            {lineIndex > 0 && <br />}
            {renderInlineMarkdown(line.replace(/^\s*>\s?/, ''))}
          </span>
        ))}
      </blockquote>
    );
  }

  return (
    <p key={index}>
      {lines.map((line, lineIndex) => (
        <span key={lineIndex}>
          {lineIndex > 0 && <br />}
          {renderInlineMarkdown(line)}
        </span>
      ))}
    </p>
  );
});

export default function KnowledgeReaderChatWidget() {
  const { user } = useAuth();
  const [chat, dispatch] = useReducer(
    readerChatReducer,
    user?.id || null,
    createReaderChatState
  );
  const [question, setQuestion] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const [mobileViewport, setMobileViewport] = useState(null);
  const launcherRef = useRef(null);
  const questionInputRef = useRef(null);
  const messagesRef = useRef(null);
  const messageIdRef = useRef(0);
  const requestGenerationRef = useRef(0);
  const requestInFlightRef = useRef(false);

  useEffect(() => {
    if (!chat.isOpen) {
      setMobileViewport(null);
      return undefined;
    }

    const visualViewport = window.visualViewport;
    const syncMobileViewport = () => {
      if (!visualViewport || window.innerWidth >= 768) {
        setMobileViewport(null);
        return;
      }

      setMobileViewport({
        height: visualViewport.height,
        bottomInset: Math.max(
          0,
          window.innerHeight - visualViewport.offsetTop - visualViewport.height
        ),
      });
    };

    syncMobileViewport();
    window.addEventListener('resize', syncMobileViewport);
    visualViewport?.addEventListener('resize', syncMobileViewport);
    visualViewport?.addEventListener('scroll', syncMobileViewport);
    return () => {
      window.removeEventListener('resize', syncMobileViewport);
      visualViewport?.removeEventListener('resize', syncMobileViewport);
      visualViewport?.removeEventListener('scroll', syncMobileViewport);
    };
  }, [chat.isOpen]);

  useEffect(() => {
    if (chat.isOpen) {
      questionInputRef.current?.focus({ preventScroll: true });
      return undefined;
    }
    return undefined;
  }, [chat.isOpen]);

  useEffect(() => {
    if (!chat.isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') dispatch({ type: 'close' });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [chat.isOpen]);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (chat.isOpen) {
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      launcherRef.current?.focus({ preventScroll: true });
    }
  }, [chat.isOpen]);

  useEffect(() => {
    if (chat.isOpen && messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [chat.isOpen, chat.messages, chat.pending]);

  useEffect(() => {
    dispatch({ type: 'accountChanged', accountId: user?.id || null });
  }, [dispatch, user?.id]);

  if (!user) return null;

  const startNewChat = () => {
    requestGenerationRef.current += 1;
    requestInFlightRef.current = false;
    dispatch({ type: 'newChat' });
    setQuestion('');
    setFailedQuestion('');
  };

  const sendQuestion = async (submittedQuestion) => {
    if (
      !submittedQuestion
      || chat.pending
      || requestInFlightRef.current
      || chat.accountId !== user.id
    ) return;

    setFailedQuestion('');
    const generation = requestGenerationRef.current;
    requestInFlightRef.current = true;
    messageIdRef.current += 1;
    const submittedMessageId = `reader-user-${messageIdRef.current}`;
    dispatch({
      type: 'appendMessage',
      message: { id: submittedMessageId, role: 'user', content: submittedQuestion },
    });
    setQuestion('');
    dispatch({ type: 'requestStarted' });

    try {
      const response = await apiPost('/ai/knowledge/reader', {
        question: submittedQuestion,
        conversation: getRecentReaderConversation(chat.messages),
      });
      if (generation !== requestGenerationRef.current) return;
      if (!isValidResponse(response)) {
        throw new Error('The Knowledge Reader returned an invalid response. Please try again.');
      }

      messageIdRef.current += 1;
      dispatch({
        type: 'requestSucceeded',
        message: {
          id: `reader-assistant-${messageIdRef.current}`,
          role: 'assistant',
          content: response.answer.trim(),
          sources: response.sources,
        },
      });
    } catch (requestError) {
      if (generation !== requestGenerationRef.current) return;
      dispatch({
        type: 'requestFailed',
        messageId: submittedMessageId,
        error: requestError.message || 'The Knowledge Reader could not answer. Please try again.',
      });
      setQuestion(submittedQuestion);
      setFailedQuestion(submittedQuestion);
    } finally {
      if (generation === requestGenerationRef.current) requestInFlightRef.current = false;
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion) return;
    setQuestion('');
    await sendQuestion(submittedQuestion);
  };

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={() => dispatch({ type: 'open' })}
        className="fixed bottom-20 right-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#3f5ce8] text-white shadow-xl transition hover:bg-[#324ecc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 md:bottom-6 md:right-6"
        aria-label="Open AI Reader chat"
        aria-expanded={chat.isOpen}
        aria-controls="knowledge-reader-panel"
        hidden={chat.isOpen}
      >
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
      </button>
      {chat.isOpen && (
        <section
          id="knowledge-reader-panel"
          role="dialog"
          aria-labelledby="knowledge-reader-title"
          style={mobileViewport ? {
            bottom: `${mobileViewport.bottomInset + 8}px`,
            height: `${Math.min(672, Math.max(192, mobileViewport.height - 16))}px`,
          } : undefined}
          className="fixed bottom-2 left-2 right-2 z-50 flex h-[min(42rem,calc(100dvh-1rem))] min-h-0 flex-col overflow-hidden rounded-2xl border border-[#e9e9ed] bg-white shadow-2xl dark:border-slate-700 dark:bg-[#1b1726] md:bottom-6 md:left-auto md:right-6 md:h-[min(36rem,calc(100dvh-3rem))] md:w-[min(24rem,calc(100vw-3rem))]"
        >
          <header className="flex items-center justify-between border-b border-[#e9e9ed] px-4 py-3 dark:border-slate-700">
            <div>
              <h2 id="knowledge-reader-title" className="text-sm font-bold text-[#17213f] dark:text-white">AI Reader</h2>
              <p className="mt-0.5 text-[11px] text-[#737b8d] dark:text-slate-400">
                Answers grounded in public Knowledge articles
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={startNewChat}
                className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-[#3f5ce8] hover:bg-[#f0f3ff] dark:text-indigo-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="mr-1 inline h-3.5 w-3.5" />
                New Chat
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'close' })}
                className="rounded-lg p-2 text-[#737b8d] hover:bg-[#f7f7f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Close AI Reader"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          <p className="border-b border-[#e9e9ed] bg-[#f7f8ff] px-4 py-2 text-[11px] leading-relaxed text-[#59627a] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            Temporary chat: messages stay in memory and may be lost if you refresh or close this tab.
          </p>

          <div
            ref={messagesRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
            role="log"
            aria-label="AI Reader conversation"
            aria-live="polite"
            aria-relevant="additions"
            aria-busy={chat.pending}
          >
            {chat.messages.length === 0 && (
              <div className="space-y-2 py-8 text-center text-xs text-[#737b8d] dark:text-slate-400">
                <p>Hi! Ask me a question based on public Knowledge articles.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuestion('What are some practical ways to build a reading habit?');
                    questionInputRef.current?.focus({ preventScroll: true });
                  }}
                  className="rounded-lg px-2 py-1 text-[#3f5ce8] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300"
                >
                  Example: What are some practical ways to build a reading habit?
                </button>
              </div>
            )}
            {chat.messages.map((message) => (
              <article
                key={message.id}
                className={`rounded-xl p-3 text-xs ${
                  message.role === 'user'
                    ? 'ml-8 bg-[#eef1ff] text-[#17213f] dark:bg-indigo-950/60 dark:text-white'
                    : 'mr-4 border border-[#e9e9ed] bg-[#fafafc] text-[#4a5265] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                }`}
              >
                <p className="mb-1 font-bold">
                  {message.role === 'user' ? 'You' : 'AI Reader'}
                </p>
                <div className="space-y-2 leading-relaxed">
                  {message.role === 'assistant'
                    ? renderMarkdown(message.content)
                    : <p className="whitespace-pre-wrap">{message.content}</p>}
                </div>
                {message.role === 'assistant' && message.sources?.length > 0 && (
                  <nav aria-label="Sources" className="mt-3 space-y-2 border-t border-[#e9e9ed] pt-2 dark:border-slate-700">
                    {message.sources.map((source) => (
                      <Link
                        key={source.articleId}
                        to={source.url}
                        className="block rounded-lg bg-white px-2.5 py-2 text-[#3f5ce8] hover:underline dark:bg-slate-900 dark:text-indigo-300"
                      >
                        <span className="block font-semibold">{source.title}</span>
                        <span className="mt-0.5 block text-[10px] text-[#737b8d] dark:text-slate-400">
                          By {source.authorName}
                        </span>
                      </Link>
                    ))}
                  </nav>
                )}
              </article>
            ))}
            {chat.pending && (
              <p role="status" className="mr-4 rounded-xl border border-[#e9e9ed] bg-[#fafafc] p-3 text-xs text-[#737b8d] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                Searching public Knowledge articles…
              </p>
            )}
          </div>

          {chat.error && (
            <div className="flex items-center justify-between gap-3 px-4 pb-2">
              <p role="alert" className="text-xs text-red-600 dark:text-red-300">{chat.error}</p>
              {failedQuestion && (
                <button
                  type="button"
                  onClick={() => {
                    setQuestion('');
                    sendQuestion(failedQuestion);
                  }}
                  disabled={chat.pending}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-[#3f5ce8] hover:bg-[#f0f3ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-slate-800"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="shrink-0 border-t border-[#e9e9ed] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-700"
          >
            <label htmlFor="knowledge-reader-question" className="sr-only">
              Ask AI Reader
            </label>
            <textarea
              ref={questionInputRef}
              id="knowledge-reader-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={2000}
              rows={2}
              disabled={chat.pending}
              placeholder="Ask a question..."
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="w-full resize-none rounded-xl border border-[#e9e9ed] bg-white p-3 text-xs text-[#17213f] placeholder:text-slate-400 focus:border-[#3f5ce8] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={chat.pending || !question.trim() || chat.accountId !== user.id}
              className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#3f5ce8] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#324ecc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {chat.pending ? 'Searching…' : 'Send'}
            </button>
          </form>
        </section>
      )}
    </>
  );
}
