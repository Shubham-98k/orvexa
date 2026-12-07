import { Heading2, AlignLeft, Quote, AlertCircle, Bookmark, Code, Image } from 'lucide-react';

export default function EditorToolbar({ onAddBlock, onAddImage }) {
  const tools = [
    { type: 'paragraph', label: '+ Paragraph', icon: AlignLeft },
    { type: 'heading2', label: '+ Section Heading', icon: Heading2 },
    { type: 'quote', label: '+ Quote', icon: Quote },
    { type: 'callout', label: '+ Callout', icon: AlertCircle },
    { type: 'sourceCitation', label: '+ Citation', icon: Bookmark },
    { type: 'code', label: '+ Code', icon: Code },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5 p-2 bg-[#f8f9fa] dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-2xl">
      <span className="text-[10px] font-bold uppercase text-[#8b92a1] dark:text-slate-400 px-2">Add Content</span>
      {tools.map(({ type, label, icon: Icon }) => (
        <button
          key={type}
          type="button"
          onClick={() => onAddBlock(type)}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-[#eef1ff] dark:hover:bg-slate-700 hover:text-[#3f5ce8] dark:hover:text-indigo-300 text-[#4a5265] dark:text-slate-200 text-xs font-semibold border border-[#e9e9ed] dark:border-slate-700 shadow-2xs transition-colors cursor-pointer"
        >
          <Icon className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      ))}
      <button
        type="button"
        onClick={onAddImage}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 text-[#4a5265] dark:text-slate-200 text-xs font-semibold border border-[#e9e9ed] dark:border-slate-700 shadow-2xs transition-colors cursor-pointer"
      >
        <Image className="w-3.5 h-3.5" />
        <span>+ Image</span>
      </button>
    </div>
  );
}
