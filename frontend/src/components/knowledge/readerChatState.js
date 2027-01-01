export const createReaderChatState = (accountId = null) => ({
  accountId,
  isOpen: false,
  messages: [],
  pending: false,
  error: '',
});

export const getRecentReaderConversation = (messages) => {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((message) => (
      message
      && ['user', 'assistant'].includes(message.role)
      && typeof message.content === 'string'
      && message.content.trim()
    ))
    .slice(-4)
    .map(({ role, content }) => ({
      role,
      content: content.trim().slice(0, 1000),
    }));
};

const isValidMessage = (message) => (
  message
  && typeof message.id === 'string'
  && message.id
  && ['user', 'assistant'].includes(message.role)
  && typeof message.content === 'string'
  && message.content.trim()
);

const appendUniqueMessage = (messages, message) => {
  if (!isValidMessage(message) || messages.some((item) => item.id === message.id)) return messages;
  return [...messages, message];
};

export const readerChatReducer = (state, action) => {
  switch (action.type) {
    case 'open':
      return { ...state, isOpen: true };
    case 'close':
      return { ...state, isOpen: false };
    case 'newChat':
      return { ...state, messages: [], pending: false, error: '' };
    case 'accountChanged':
      return action.accountId === state.accountId
        ? state
        : createReaderChatState(action.accountId);
    case 'appendMessage':
      return {
        ...state,
        messages: appendUniqueMessage(state.messages, action.message),
      };
    case 'requestStarted':
      return { ...state, pending: true, error: '' };
    case 'requestSucceeded':
      return {
        ...state,
        pending: false,
        messages: appendUniqueMessage(state.messages, action.message),
      };
    case 'requestFailed':
      return {
        ...state,
        pending: false,
        error: action.error,
        messages: state.messages.filter((message) => message.id !== action.messageId),
      };
    default:
      return state;
  }
};
