import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, RotateCcw, Send, X } from 'lucide-react';
import { apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

const MAX_CONTEXT_MESSAGES = 4;
const MAX_CONTEXT_MESSAGE_CHARS = 1000;

const getRecentConversation = (messages) => messages
  .filter((message) => (
    message
    && ['user', 'assistant'].includes(message.role)
    && typeof message.content === 'string'
    && message.content.trim()
  ))
  .slice(-MAX_CONTEXT_MESSAGES)
  .map(({ role, content }) => ({
    role,
    content: content.trim().slice(0, MAX_CONTEXT_MESSAGE_CHARS),
  }));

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

export default function KnowledgeReaderChatWidget() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const messagesRef = useRef(null);
  const messageIdRef = useRef(0);
  const requestGenerationRef = useRef(0);

  useEffect(() => {
    if (isOpen && messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [isOpen, messages, pending]);

  if (!user) return null;

  const startNewChat = () => {
    requestGenerationRef.current += 1;
    setMessages([]);
    setQuestion('');
    setError('');
    setPending(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion || pending) return;

    const generation = requestGenerationRef.current;
    messageIdRef.current += 1;
    const submittedMessageId = `reader-user-${messageIdRef.current}`;
    setMessages((current) => [
      ...current,
      { id: submittedMessageId, role: 'user', content: submittedQuestion },
    ]);
    setQuestion('');
    setError('');
    setPending(true);

    try {
      const response = await apiPost('/ai/knowledge/reader', {
        question: submittedQuestion,
        conversation: getRecentConversation(messages),
      });
      if (generation !== requestGenerationRef.current) return;
      if (!isValidResponse(response)) {
        throw new Error('The Knowledge Reader returned an invalid response. Please try again.');
      }

      messageIdRef.current += 1;
      setMessages((current) => [
        ...current,
        {
          id: `reader-assistant-${messageIdRef.current}`,
          role: 'assistant',
          content: response.answer.trim(),
          sources: response.sources,
        },
      ]);
    } catch (requestError) {
      if (generation !== requestGenerationRef.current) return;
      setMessages((current) => current.filter((message) => message.id !== submittedMessageId));
      setQuestion(submittedQuestion);
      setError(requestError.message || 'The Knowledge Reader could not answer. Please try again.');
    } finally {
      if (generation === requestGenerationRef.current) setPending(false);
    }
  };

  return (
    <>
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#3f5ce8] px-4 py-3 text-sm font-bold text-white shadow-xl transition hover:bg-[#324ecc] md:bottom-6 md:right-6"
          aria-label="Open Knowledge Reader"
        >
          <MessageCircle className="h-4 w-4" />
          Ask Knowledge
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="Knowledge Reader chat"
          className="fixed bottom-20 right-3 z-40 flex h-[min(36rem,calc(100vh-7rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-[#e9e9ed] bg-white shadow-2xl dark:border-slate-700 dark:bg-[#1b1726] md:bottom-6 md:right-6"
        >
          <header className="flex items-center justify-between border-b border-[#e9e9ed] px-4 py-3 dark:border-slate-700">
            <div>
              <h2 className="text-sm font-bold text-[#17213f] dark:text-white">Knowledge Reader</h2>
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
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-2 text-[#737b8d] hover:bg-[#f7f7f8] dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Close Knowledge Reader"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <p className="border-b border-[#e9e9ed] bg-[#f7f8ff] px-4 py-2 text-[11px] leading-relaxed text-[#59627a] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            Temporary chat: messages stay in memory and may be lost if you refresh or close this tab.
          </p>

          <div
            ref={messagesRef}
            className="flex-1 space-y-3 overflow-y-auto p-4"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.length === 0 && (
              <p className="py-8 text-center text-xs text-[#737b8d] dark:text-slate-400">
                Ask a question about public Knowledge articles.
              </p>
            )}
            {messages.map((message) => (
              <article
                key={message.id}
                className={`rounded-xl p-3 text-xs ${
                  message.role === 'user'
                    ? 'ml-8 bg-[#eef1ff] text-[#17213f] dark:bg-indigo-950/60 dark:text-white'
                    : 'mr-4 border border-[#e9e9ed] bg-[#fafafc] text-[#4a5265] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                }`}
              >
                <p className="mb-1 font-bold">
                  {message.role === 'user' ? 'You' : 'Knowledge Reader'}
                </p>
                <p className="whitespace-pre-line leading-relaxed">{message.content}</p>
                {message.role === 'assistant' && message.sources?.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-[#e9e9ed] pt-2 dark:border-slate-700">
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
                  </div>
                )}
              </article>
            ))}
            {pending && (
              <p className="mr-4 rounded-xl border border-[#e9e9ed] bg-[#fafafc] p-3 text-xs text-[#737b8d] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                Looking through public Knowledge articles…
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="px-4 pb-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="border-t border-[#e9e9ed] p-3 dark:border-slate-700">
            <label htmlFor="knowledge-reader-question" className="sr-only">
              Ask a Knowledge question
            </label>
            <textarea
              id="knowledge-reader-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={2000}
              rows={2}
              disabled={pending}
              placeholder="Ask a question..."
              className="w-full resize-none rounded-xl border border-[#e9e9ed] bg-white p-3 text-xs text-[#17213f] placeholder:text-slate-400 focus:border-[#3f5ce8] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={pending || !question.trim()}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#3f5ce8] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#324ecc] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {pending ? 'Searching...' : 'Ask'}
            </button>
          </form>
        </section>
      )}
    </>
  );
}
