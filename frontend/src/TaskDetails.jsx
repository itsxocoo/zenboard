import React, { useState, useEffect, useRef } from 'react';
import {
  getTaskComments, createComment, deleteComment,
  getTaskAttachments, uploadAttachment, deleteAttachment,
} from './api/tasks.api';

const formatBytes = (b) => {
  if (!b && b !== 0) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
};

function MentionInput({ value, onChange, onSubmit, members, placeholder }) {
  const ref = useRef(null);
  const [popup, setPopup] = useState(null);

  const handleChange = (e) => {
    const v = e.target.value;
    onChange(v);
    const pos = e.target.selectionStart;
    const upTo = v.slice(0, pos);
    const m = upTo.match(/@(\w*)$/);
    if (m) setPopup({ start: pos - m[0].length, query: m[1].toLowerCase() });
    else setPopup(null);
  };

  const insert = (member) => {
    if (!popup || !ref.current) return;
    const before = value.slice(0, popup.start);
    const after = value.slice(ref.current.selectionStart);
    const next = `${before}@${member.username} ${after}`;
    onChange(next);
    setPopup(null);
    setTimeout(() => {
      ref.current?.focus();
      const cursor = (before + `@${member.username} `).length;
      ref.current.setSelectionRange(cursor, cursor);
    }, 0);
  };

  const filtered = popup
    ? (members || []).filter((m) => m.username.toLowerCase().includes(popup.query)).slice(0, 5)
    : [];

  return (
    <div className="relative">
      <textarea
        ref={ref}
        value={value}
        onChange={handleChange}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        rows={2}
        className="w-full bg-black/40 text-stone-200 placeholder-stone-500 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 resize-none"
      />
      {popup && filtered.length > 0 && (
        <div className="absolute bottom-full mb-1 left-0 bg-stone-800 border border-white/10 rounded-lg shadow-xl overflow-hidden z-10 min-w-[180px]">
          {filtered.map((m) => (
            <button
              key={m.id || m.username}
              type="button"
              onClick={() => insert(m)}
              className="w-full text-left px-3 py-1.5 text-sm text-stone-200 hover:bg-amber-700/40 flex items-center justify-between gap-2"
            >
              <span><span className="text-amber-300">@</span>{m.username}</span>
              <span className="text-stone-500 text-xs">{m.role}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const renderWithMentions = (text) => {
  const parts = (text || '').split(/(@\w+)/g);
  return parts.map((p, i) =>
    p.startsWith('@')
      ? <span key={i} className="text-amber-300 font-semibold">{p}</span>
      : <span key={i}>{p}</span>
  );
};

function AttachmentPills({ taskId, attachments, setAttachments, onError, canEdit = true }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true);
    for (const file of files) {
      try {
        const res = await uploadAttachment(taskId, file);
        setAttachments((prev) => [...prev, res.data]);
      } catch (err) {
        onError?.(err.message || 'Upload failed');
      }
    }
    setBusy(false);
  };

  const remove = async (id) => {
    try {
      await deleteAttachment(taskId, id);
      setAttachments((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      onError?.(err.message || 'Delete failed');
    }
  };

  return (
    <div>
      {canEdit && (
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault(); setOver(false);
            upload(Array.from(e.dataTransfer.files));
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer text-center py-4 px-3 rounded-xl border-2 border-dashed text-xs transition-all ${
            over
              ? 'border-amber-500 bg-amber-900/20 text-amber-200'
              : 'border-white/15 text-stone-400 hover:border-amber-600/40 hover:text-stone-200'
          }`}
        >
          {busy ? 'Uploading...' : 'Drag & drop files here, or click to browse'}
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => upload(Array.from(e.target.files || []))}
          />
        </div>
      )}
      {!canEdit && attachments.length === 0 && <p className="text-xs text-stone-500 italic">No attachments.</p>}
      {attachments.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {attachments.map((a) => (
            <div
              key={a.id}
              className="flex items-center gap-2 bg-stone-800/70 hover:bg-stone-800 border border-white/10 rounded-lg px-3 py-1.5 group/att"
            >
              <span className="text-stone-400 shrink-0">📎</span>
              <a
                href={a.file_url || a.file}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-stone-200 truncate flex-1 hover:underline"
                title={a.name || a.filename}
              >
                {a.name || a.filename || 'file'}
              </a>
              <span className="text-xs text-stone-500 shrink-0">{formatBytes(a.size || 0)}</span>
              {canEdit && (
                <button
                  onClick={() => remove(a.id)}
                  className="text-stone-400 hover:text-red-400 text-sm shrink-0 opacity-60 group-hover/att:opacity-100"
                  title="Remove"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CommentList({ comments, onDelete, currentUserId, canEdit = true }) {
  if (!comments.length) return <p className="text-xs text-stone-500 italic">No comments yet.</p>;
  return (
    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
      {comments.map((c) => {
        const author = c.author_username || c.author?.username;
        const authorId = c.author_id ?? c.author?.id;
        const ts = c.created_at ? new Date(c.created_at).toLocaleString('en-GB') : '';
        return (
          <div key={c.id} className="bg-stone-800/60 rounded-lg px-3 py-2 border border-white/5 group/cmt">
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-xs font-semibold text-amber-300">{author}</span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-stone-500">{ts}</span>
                {canEdit && currentUserId && authorId === currentUserId && (
                  <button
                    onClick={() => onDelete(c.id)}
                    className="opacity-0 group-hover/cmt:opacity-100 text-stone-500 hover:text-red-400 text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
            <div className="text-sm text-stone-200 whitespace-pre-wrap break-words">
              {renderWithMentions(c.body || '')}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function TaskDetails({ task, members, currentUserId, onError, onCommentCreated, onSubscribe, canEdit = true }) {
  const [comments, setComments] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!task?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const [c, a] = await Promise.all([getTaskComments(task.id), getTaskAttachments(task.id)]);
        if (!cancelled) {
          setComments(c.data || []);
          setAttachments(a.data || []);
        }
      } catch (err) {
        onError?.(err.message || 'Failed to load details');
      }
    })();
    return () => { cancelled = true; };
  }, [task?.id]);

  useEffect(() => {
    if (!task?.id || !onSubscribe) return;
    return onSubscribe((event, payload) => {
      if (!payload) return;
      const tid = payload.task ?? payload.task_id;
      if (tid !== task.id) return;
      switch (event) {
        case 'comment.created':
          setComments((prev) => prev.find((c) => c.id === payload.id) ? prev : [...prev, payload]);
          break;
        case 'comment.deleted':
          setComments((prev) => prev.filter((c) => c.id !== payload.id));
          break;
        case 'attachment.created':
          setAttachments((prev) => prev.find((a) => a.id === payload.id) ? prev : [...prev, payload]);
          break;
        case 'attachment.deleted':
          setAttachments((prev) => prev.filter((a) => a.id !== payload.id));
          break;
        default:
          break;
      }
    });
  }, [task?.id, onSubscribe]);

  const submit = async () => {
    if (!draft.trim() || posting) return;
    setPosting(true);
    try {
      const mentions = Array.from(new Set((draft.match(/@(\w+)/g) || []).map((m) => m.slice(1))));
      const res = await createComment(task.id, { body: draft.trim(), mentions });
      setComments((prev) => [...prev, res.data]);
      setDraft('');
      onCommentCreated?.(res.data);
    } catch (err) {
      onError?.(err.message || 'Failed to post comment');
    } finally {
      setPosting(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteComment(task.id, id);
      setComments((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      onError?.(err.message || 'Failed to delete comment');
    }
  };

  return (
    <div className="space-y-5 pt-4 mt-4 border-t border-white/10">
      <section>
        <h4 className="text-xs uppercase tracking-wider text-stone-400 font-semibold mb-2">Attachments</h4>
        <AttachmentPills
          taskId={task.id}
          attachments={attachments}
          setAttachments={setAttachments}
          onError={onError}
          canEdit={canEdit}
        />
      </section>

      <section>
        <h4 className="text-xs uppercase tracking-wider text-stone-400 font-semibold mb-2">
          Comments {comments.length > 0 && <span className="text-stone-500">({comments.length})</span>}
        </h4>
        <CommentList comments={comments} onDelete={remove} currentUserId={currentUserId} canEdit={canEdit} />
        {canEdit && (
          <div className="mt-2 space-y-2">
            <MentionInput
              value={draft}
              onChange={setDraft}
              onSubmit={submit}
              members={members}
              placeholder="Write a comment... use @ to mention. Ctrl+Enter to send."
            />
            <button
              onClick={submit}
              disabled={posting || !draft.trim()}
              className="bg-amber-700 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-stone-50 font-semibold text-sm px-4 py-1.5 rounded-lg"
            >
              {posting ? 'Posting...' : 'Post comment'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}