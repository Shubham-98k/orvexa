import { useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { AlertCircle, ArrowRight, RotateCcw, Sparkles } from 'lucide-react';
import { apiPatch } from '../../api/client';
import { updateCurrentUser } from '../../store/slices/authSlice';
import {
  DEFAULT_ONBOARDING_TOPICS,
  saveOnboardingInterests,
  toggleTopicSelection,
} from '../../utils/onboardingInterests';

export default function SignupInterestsStep({ onComplete, onSkip }) {
  const dispatch = useDispatch();
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const savingRef = useRef(false);

  const handleToggleTopic = (topic) => {
    if (savingRef.current) return;
    setError('');
    setSelectedTopics((prev) => toggleTopicSelection(prev, topic));
  };

  const handleContinue = async () => {
    if (savingRef.current) return;
    if (selectedTopics.length === 0) {
      onSkip();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError('');

    try {
      const result = await saveOnboardingInterests({
        selectedTopics,
        patchUserFn: (payload) => apiPatch('/users/me', payload),
      });
      if (!result.skipped && Array.isArray(result.savedInterests)) {
        dispatch(updateCurrentUser({ interests: result.savedInterests }));
      }
      onComplete();
    } catch (err) {
      setError(err?.message || 'Unable to save your interests right now. Please retry or skip.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSkip = () => {
    if (savingRef.current) return;
    onSkip();
  };

  return (
    <div className="space-y-5">
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#eef2ff] dark:bg-indigo-950/50 text-[#3f5ce8] dark:text-indigo-300 text-[11px] font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Optional step</span>
        </div>
        <h2 className="text-lg font-black text-[#17213f] dark:text-(--ink) tracking-tight">
          Choose topics you care about
        </h2>
        <p className="text-xs text-[#737b8d] dark:text-(--ink-2) leading-relaxed">
          Pick a few interests to personalize Discover. You can always add or change them later in your Profile.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#fff0ee] dark:bg-red-950/40 border border-[#fddedb] dark:border-red-900 text-[#bd625e] dark:text-red-300 text-xs flex items-start justify-between gap-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
          <button
            type="button"
            onClick={handleContinue}
            disabled={saving}
            className="inline-flex items-center gap-1 font-bold underline shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Topic interests">
        {DEFAULT_ONBOARDING_TOPICS.map((topic) => {
          const isSelected = selectedTopics.some(
            (item) => item.trim().toLowerCase() === topic.toLowerCase()
          );
          return (
            <button
              key={topic}
              type="button"
              disabled={saving}
              aria-pressed={isSelected}
              onClick={() => handleToggleTopic(topic)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer disabled:opacity-60 ${
                isSelected
                  ? 'bg-[#3f5ce8] text-white border-[#3f5ce8] shadow-xs'
                  : 'bg-[#f7f7f8] dark:bg-(--surface-2) text-[#38425b] dark:text-(--ink) border-[#e9e9ed] dark:border-(--border-strong) hover:border-[#3f5ce8]'
              }`}
            >
              {topic}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5 pt-2">
        <button
          type="button"
          onClick={handleSkip}
          disabled={saving}
          className="px-4 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs font-bold text-[#737b8d] dark:text-(--ink-2) hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
        >
          Skip
        </button>
        <button
          type="button"
          onClick={handleContinue}
          disabled={saving}
          className="flex-1 bg-[#3f5ce8] hover:bg-[#324ecc] text-white py-2.5 px-4 rounded-xl font-bold text-xs shadow-[0_4px_12px_rgba(63,92,232,0.24)] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-60"
        >
          <span>{saving ? 'Saving interests…' : 'Continue'}</span>
          {!saving && <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />}
        </button>
      </div>
    </div>
  );
}
