import { useState } from 'react';

const INTEREST_ALLOWED_CHARS = /^[\p{L}\p{N}\s+#./&-]+$/u;
const SHORT_ALLOWED_INTERESTS = new Set(['c', 'r', 'c++', 'c#', '2d', '3d', 'f1']);
const YEAR_SUFFIX_TECH = /^[\p{L}]{2,}(?:19|20)\d{2}$/u;

function isValidInterestLabel(interest) {
  if (!INTEREST_ALLOWED_CHARS.test(interest)) return false;
  if (SHORT_ALLOWED_INTERESTS.has(interest.toLowerCase())) return true;
  const letterCount = (interest.match(/\p{L}/gu) || []).length;
  const digitCount = (interest.match(/\p{N}/gu) || []).length;
  if (letterCount < 2) return false;
  if (YEAR_SUFFIX_TECH.test(interest)) return true;
  if (digitCount > letterCount || /\p{N}{3,}/u.test(interest)) return false;
  return true;
}

// This component manages the user's interest list.
// The parent component owns the actual profile state.
export default function ProfileInterestsEditor({
  interests = [],
  onChange,
  disabled = false,
  maxInterests = 20,
}) {
  // Stores the text currently typed by the user.
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState('');

  const atLimit = interests.length >= maxInterests;

  // Add a new interest when the user clicks Add or presses Enter.
  const handleAddInterest = () => {
    const newInterest = input.trim();

    // Ignore empty input.
    if (!newInterest) return;

    if (atLimit) {
      setFeedback(`You can add up to ${maxInterests} interests.`);
      return;
    }

    if (!isValidInterestLabel(newInterest)) {
      setFeedback('Enter a valid topic name (e.g. React, UI/UX, Node.js — not numbers or random symbols).');
      return;
    }

    // Prevent duplicate interests, ignoring letter case.
    const alreadyExists = interests.some(
      (interest) => interest.toLowerCase() === newInterest.toLowerCase()
    );

    if (alreadyExists) {
      setFeedback(`"${newInterest}" is already in your interests.`);
      setInput('');
      return;
    }

    // Send the updated list to the parent component.
    onChange([...interests, newInterest]);

    // Clear the input and any previous message after adding.
    setInput('');
    setFeedback('');
  };

  // Remove an interest using its index.
  const handleRemoveInterest = (indexToRemove) => {
    const updatedInterests = interests.filter(
      (_, index) => index !== indexToRemove
    );

    onChange(updatedInterests);
    setFeedback('');
  };

  return (
    <div className="space-y-3">
      <label
        htmlFor="profile-interests-input"
        className="block text-xs font-bold text-[#17213f] dark:text-white"
      >
        Your Interests
      </label>

      {/* Input and Add button */}
      <div className="flex gap-2">
        <input
          id="profile-interests-input"
          type="text"
          value={input}
          disabled={disabled || atLimit}
          maxLength={50}
          placeholder={atLimit ? `Maximum ${maxInterests} interests reached` : 'Enter an interest...'}
          onChange={(e) => {
            setInput(e.target.value);
            if (feedback) setFeedback('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddInterest();
            }
          }}
          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-[#f7f7f8] dark:bg-slate-800 text-[#17213f] dark:text-white disabled:opacity-50"
        />

        <button
          type="button"
          onClick={handleAddInterest}
          disabled={disabled || atLimit || !input.trim()}
          className="px-4 py-2 rounded-xl bg-[#e66c68] text-white text-xs font-bold disabled:opacity-50"
        >
          Add
        </button>
      </div>

      {feedback && (
        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300" role="status">
          {feedback}
        </p>
      )}
      {!feedback && atLimit && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {interests.length}/{maxInterests} interests added (maximum reached).
        </p>
      )}
      {!feedback && !atLimit && input.trim() && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Click Add or press Enter to include &ldquo;{input.trim()}&rdquo; before saving.
        </p>
      )}

      {/* Display all added interests */}
      <div className="flex flex-wrap gap-2">
        {interests.map((interest, index) => (
          <span
            key={interest.toLowerCase()}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {interest}

            <button
              type="button"
              disabled={disabled}
              onClick={() => handleRemoveInterest(index)}
              aria-label={`Remove ${interest}`}
              className="text-red-500 font-bold disabled:opacity-50"
            >
              ×
            </button>
          </span>
        ))}

        {interests.length === 0 && (
          <p className="text-xs text-slate-400">
            No interests added yet.
          </p>
        )}
      </div>
    </div>
  );
}
