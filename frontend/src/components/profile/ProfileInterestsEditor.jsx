import { useState } from 'react';

// This component manages the user's interest list.
// The parent component owns the actual profile state.
export default function ProfileInterestsEditor({
  interests = [],
  onChange,
  disabled = false,
}) {
  // Stores the text currently typed by the user.
  const [input, setInput] = useState('');

  // Add a new interest when the user clicks Add or presses Enter.
  const handleAddInterest = () => {
    const newInterest = input.trim();

    // Ignore empty input.
    if (!newInterest) return;

    // Prevent duplicate interests, ignoring letter case.
    const alreadyExists = interests.some(
      (interest) =>
        interest.toLowerCase() === newInterest.toLowerCase()
    );

    if (alreadyExists) {
      setInput('');
      return;
    }

    // Send the updated list to the parent component.
    onChange([...interests, newInterest]);

    // Clear the input after adding.
    setInput('');
  };

  // Remove an interest using its index.
  const handleRemoveInterest = (indexToRemove) => {
    const updatedInterests = interests.filter(
      (_, index) => index !== indexToRemove
    );

    onChange(updatedInterests);
  };

  return (
    <div className="space-y-3">
      <label className="block text-xs font-bold text-[#17213f] dark:text-white">
        Your Interests
      </label>

      {/* Input and Add button */}
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          disabled={disabled}
          maxLength={50}
          placeholder="Enter an interest..."
          onChange={(e) => setInput(e.target.value)}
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
          disabled={disabled || !input.trim()}
          className="px-4 py-2 rounded-xl bg-[#e66c68] text-white text-xs font-bold disabled:opacity-50"
        >
          Add
        </button>
      </div>

      {/* Display all added interests */}
      <div className="flex flex-wrap gap-2">
        {interests.map((interest, index) => (
          <span
            key={`${interest}-${index}`}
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
