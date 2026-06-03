import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { searchUnsplash, trackUnsplashDownload } from './api/tasks.api';

async function applyCover(task, photo, onUpdate, onError) {
  try {
    await onUpdate(task.id, {
      cover_image_url: photo.urls.regular,
      cover_image_attribution: {
        photographer_name: photo.user.name,
        photographer_link: photo.user.link,
        unsplash_id: photo.id,
      },
    });
    trackUnsplashDownload(photo.download_location).catch(() => {});
  } catch (err) {
    onError?.(err.message || 'Failed to set cover');
  }
}

function SearchPanel({ onPick, onError }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const runSearch = async (e) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    try {
      const res = await searchUnsplash(query.trim());
      setResults(res.data?.results || []);
    } catch (err) {
      onError?.(err.message || 'Unsplash search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <form onSubmit={runSearch} className="flex gap-2">
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search photos... (e.g. ocean, desk, nature)"
          className="flex-1 bg-black/40 text-stone-100 placeholder-stone-500 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60"
        />
        <button type="submit" disabled={loading} className="bg-amber-700 hover:bg-amber-600 disabled:opacity-50 text-stone-50 text-sm font-semibold px-3 rounded-lg">
          {loading ? '...' : 'Search'}
        </button>
      </form>

      {loading && <p className="text-xs text-stone-500">Searching...</p>}
      {!loading && searched && results.length === 0 && <p className="text-xs text-stone-500 italic">No results.</p>}

      {results.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5 max-h-72 overflow-y-auto">
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPick(p)}
              title={p.description || `Photo by ${p.user.name}`}
              className="group/ph relative aspect-video rounded-lg overflow-hidden border border-white/10 hover:border-amber-500 transition-all"
            >
              <img
                src={p.urls.thumb}
                alt=""
                loading="lazy"
                className="w-full h-full object-cover transition-opacity group-hover/ph:opacity-80"
                onMouseEnter={(e) => { e.currentTarget.src = p.urls.small; }}
              />
            </button>
          ))}
        </div>
      )}

      <p className="text-[10px] text-stone-600">Photos via Unsplash</p>
    </div>
  );
}

function CoverPreview({ task }) {
  const cover = task?.cover_image_url;
  const attr = task?.cover_image_attribution || {};
  if (!cover) return null;
  return (
    <div>
      <img src={cover} alt="" className="w-full h-32 object-cover rounded-xl border border-white/10" />
      {attr.photographer_name && (
        <p className="text-[10px] text-stone-500 mt-1">
          Photo by{' '}
          <a href={attr.photographer_link} target="_blank" rel="noreferrer" className="text-amber-300 hover:text-amber-200">
            {attr.photographer_name}
          </a>{' '}
          on Unsplash
        </p>
      )}
    </div>
  );
}

// Inline section used inside the task edit modal.
export function CoverPicker({ task, onUpdate, onError }) {
  const [open, setOpen] = useState(false);
  const cover = task?.cover_image_url;

  const removeCover = async () => {
    try {
      await onUpdate(task.id, { cover_image_url: null, cover_image_attribution: null });
    } catch (err) {
      onError?.(err.message || 'Failed to remove cover');
    }
  };

  return (
    <section className="pt-4 mt-4 border-t border-white/10">
      <h4 className="text-xs uppercase tracking-wider text-stone-400 font-semibold mb-2">Cover image</h4>

      {cover ? (
        <div className="mb-2">
          <CoverPreview task={task} />
          <div className="flex gap-3 mt-1.5">
            <button onClick={() => setOpen((v) => !v)} className="text-xs text-sky-300 hover:text-sky-200">Change</button>
            <button onClick={removeCover} className="text-xs text-red-400/80 hover:text-red-400">Remove</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen((v) => !v)} className="text-xs text-amber-400 hover:text-amber-300 font-semibold">
          + Add cover from Unsplash
        </button>
      )}

      {open && (
        <div className="mt-2">
          <SearchPanel
            onError={onError}
            onPick={async (p) => { await applyCover(task, p, onUpdate, onError); setOpen(false); }}
          />
        </div>
      )}
    </section>
  );
}

// One-click icon button on the card that opens the picker in a modal.
export function CoverButton({ task, onUpdate, onError, className }) {
  const [open, setOpen] = useState(false);

  const removeCover = async () => {
    try {
      await onUpdate(task.id, { cover_image_url: null, cover_image_attribution: null });
    } catch (err) {
      onError?.(err.message || 'Failed to remove cover');
    }
  };

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title={task.cover_image_url ? 'Change cover image' : 'Add cover image'}
        className={className || 'text-xs text-stone-400 hover:text-amber-300'}
      >
        🖼
      </button>

      {open && createPortal(
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60] flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-stone-900 border border-white/10 rounded-3xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-amber-100">Cover image</h3>
              <button onClick={() => setOpen(false)} className="text-stone-400 hover:text-stone-200">✕</button>
            </div>

            {task.cover_image_url && (
              <div className="mb-3">
                <CoverPreview task={task} />
                <button onClick={removeCover} className="text-xs text-red-400/80 hover:text-red-400 mt-1.5">Remove current cover</button>
              </div>
            )}

            <SearchPanel
              onError={onError}
              onPick={async (p) => { await applyCover(task, p, onUpdate, onError); setOpen(false); }}
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

export default CoverPicker;
