import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { jwtDecode } from 'jwt-decode';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import {
  getAllTasks, createTask, deleteTask, updateTask,
  getAllLists, createList, deleteList,
  getAllWorkspaces, createWorkspace, updateWorkspace, deleteWorkspace,
  getWorkspaceMembers, inviteMember,
  buildWorkspaceWsUrl,
} from './api/tasks.api';
import Login from './Login';
import Register from './Register';
import ResetPassword, { ForgotPassword } from './ResetPassword';
import TaskDetails from './TaskDetails';
import CoverPicker, { CoverButton } from './UnsplashPicker';
import SettingsModal from './SettingsModal';

const LIST_COLORS = {
  amber:   { header: 'bg-gradient-to-br from-yellow-700 to-amber-900',   accent: 'text-yellow-100',   swatch: 'bg-amber-600' },
  emerald: { header: 'bg-gradient-to-br from-emerald-800 to-green-950',  accent: 'text-emerald-100',  swatch: 'bg-emerald-600' },
  stone:   { header: 'bg-gradient-to-br from-stone-700 to-stone-900',    accent: 'text-stone-100',    swatch: 'bg-stone-500' },
  purple:  { header: 'bg-gradient-to-br from-purple-900 to-fuchsia-950', accent: 'text-purple-100',   swatch: 'bg-purple-600' },
  rose:    { header: 'bg-gradient-to-br from-rose-800 to-rose-950',      accent: 'text-rose-100',     swatch: 'bg-rose-600' },
  sky:     { header: 'bg-gradient-to-br from-sky-800 to-sky-950',        accent: 'text-sky-100',      swatch: 'bg-sky-600' },
  teal:    { header: 'bg-gradient-to-br from-teal-800 to-teal-950',      accent: 'text-teal-100',     swatch: 'bg-teal-600' },
  orange:  { header: 'bg-gradient-to-br from-orange-800 to-orange-950',  accent: 'text-orange-100',   swatch: 'bg-orange-600' },
};
const COLOR_KEYS = Object.keys(LIST_COLORS);
const MAX_LISTS = 10;
const ROLES = ['admin', 'editor', 'viewer'];

const PRIORITIES = {
  high:   { label: 'High',   border: 'border-l-red-500',     dot: 'bg-red-500',     text: 'text-red-300' },
  medium: { label: 'Medium', border: 'border-l-amber-500',   dot: 'bg-amber-500',   text: 'text-amber-200' },
  low:    { label: 'Low',    border: 'border-l-emerald-500', dot: 'bg-emerald-500', text: 'text-emerald-200' },
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const formatDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};
const hhmm = (t) => (t ? t.slice(0, 5) : '');
const timeRange = (start, end) => {
  if (!start && !end) return '';
  if (start && end) return `${hhmm(start)}–${hhmm(end)}`;
  return hhmm(start || end);
};

const MODAL_OVERLAY = 'fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-0 md:p-4';
const MODAL_CARD    = 'bg-stone-900 border border-white/10 w-full h-full md:h-auto md:max-h-[90vh] md:max-w-md md:rounded-3xl rounded-none p-5 overflow-y-auto shadow-2xl';

function useWorkspaceSocket(workspaceId, onEvent) {
  const wsRef = useRef(null);
  useEffect(() => {
    if (!workspaceId) return;
    const ws = new WebSocket(buildWorkspaceWsUrl(workspaceId));
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      try { onEvent(JSON.parse(ev.data)); } catch {}
    };
    ws.onerror = () => {};
    return () => { try { ws.close(); } catch {} };
  }, [workspaceId, onEvent]);
}

function PickerInput({ type, value, onChange, placeholder, icon, className }) {
  const ref = useRef(null);
  const open = () => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try { el.showPicker(); return; } catch {}
    }
    el.focus(); el.click();
  };
  const display = type === 'date' && value ? formatDate(value) : value;
  return (
    <div onClick={open} className={`cursor-pointer bg-black/40 text-stone-200 text-xs px-3 py-2 rounded-lg border border-white/10 hover:border-amber-600/40 flex items-center gap-2 ${className || 'flex-1'}`}>
      <span className="text-stone-400">{icon}</span>
      <span className={value ? 'text-stone-100' : 'text-stone-500'}>{display || placeholder}</span>
      {value && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onChange(''); }} className="ml-auto text-stone-500 hover:text-red-400">×</button>
      )}
      <input ref={ref} type={type} value={value || ''} onChange={(e) => onChange(e.target.value)} className="sr-only" tabIndex={-1} />
    </div>
  );
}

function SubtaskList({ subtasks, onChange }) {
  const [draft, setDraft] = useState('');
  const list = subtasks || [];
  const toggle = (i) => onChange(list.map((s, idx) => idx === i ? { ...s, done: !s.done } : s));
  const add = () => { if (!draft.trim()) return; onChange([...list, { text: draft.trim(), done: false }]); setDraft(''); };
  const remove = (i) => onChange(list.filter((_, idx) => idx !== i));
  return (
    <div className="mt-3 space-y-1.5">
      {list.map((s, i) => (
        <div key={i} className="flex items-center gap-2 group/sub">
          <input type="checkbox" checked={!!s.done} onChange={() => toggle(i)} className="accent-amber-600 cursor-pointer" />
          <span className={`text-sm flex-1 ${s.done ? 'line-through text-stone-500' : 'text-stone-200'}`}>{s.text}</span>
          <button onClick={() => remove(i)} className="opacity-0 group-hover/sub:opacity-100 text-xs text-stone-500 hover:text-red-400">×</button>
        </div>
      ))}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        placeholder="+ subtask"
        className="w-full bg-black/40 text-stone-200 placeholder-stone-500 text-xs px-2 py-1.5 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 mt-1"
      />
    </div>
  );
}

function TaskCard({ task, onUpdate, onDelete, onEdit, onError, canEdit = true }) {
  const [expanded, setExpanded] = useState(false);
  const prio = PRIORITIES[task.priority] || PRIORITIES.medium;
  const range = timeRange(task.due_time, task.end_time);
  return (
    <div className={`bg-stone-900/70 backdrop-blur-sm rounded-2xl p-4 shadow-lg border-l-4 ${prio.border} hover:bg-stone-900/90 transition-all`}>
      {task.cover_image_url && (
        <div className="-mx-4 -mt-4 mb-3">
          <img src={task.cover_image_url} alt="" loading="lazy" className="w-full h-24 object-cover rounded-t-xl" />
          {task.cover_image_attribution?.photographer_name && (
            <p className="text-[9px] text-stone-500 px-4 pt-1">
              Photo by{' '}
              <a
                href={task.cover_image_attribution.photographer_link}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-amber-300"
              >
                {task.cover_image_attribution.photographer_name}
              </a>{' '}
              on Unsplash
            </p>
          )}
        </div>
      )}
      <div className="flex items-center gap-2 mb-2 text-xs">
        <span className={`w-2 h-2 rounded-full ${prio.dot}`}></span>
        <span className={prio.text}>{prio.label}</span>
        {(task.due_date || range) && (
          <span className="text-stone-400 ml-auto">
            📅 {task.due_date ? formatDate(task.due_date) : ''}{range ? ` ${range}` : ''}
          </span>
        )}
      </div>
      <p className={`font-medium ${task.completed ? 'line-through text-stone-500' : 'text-stone-100'}`}>{task.title}</p>
      {expanded && task.notes && <p className="text-sm text-stone-400 mt-2 whitespace-pre-wrap">{task.notes}</p>}
      {expanded && <SubtaskList subtasks={task.subtasks} onChange={(subtasks) => onUpdate(task.id, { subtasks })} />}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/5">
        {canEdit ? (
          <button onClick={() => onUpdate(task.id, { completed: !task.completed })} className="text-xs text-amber-400 hover:text-amber-300 font-semibold">
            {task.completed ? '↺ Reopen' : '✓ Complete'}
          </button>
        ) : (
          <span className="text-xs text-stone-500">{task.completed ? '✓ Completed' : 'Pending'}</span>
        )}
        <div className="flex gap-3 items-center">
          {canEdit && <CoverButton task={task} onUpdate={onUpdate} onError={onError} />}
          {canEdit && onEdit && <button onClick={() => onEdit(task)} className="text-xs text-sky-300 hover:text-sky-200">Edit</button>}
          <button onClick={() => setExpanded(!expanded)} className="text-xs text-stone-400 hover:text-stone-200">{expanded ? 'Hide' : 'Details'}</button>
          {canEdit && <button onClick={() => onDelete(task.id)} className="text-xs text-red-400/70 hover:text-red-400">Delete</button>}
        </div>
      </div>
    </div>
  );
}

function TaskFormFields({ value, onChange, lists, showListSelect, readOnly = false }) {
  const v = value;
  const set = (patch) => { if (!readOnly) onChange({ ...v, ...patch }); };
  return (
    <div className="space-y-2">
      <input autoFocus disabled={readOnly} type="text" value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="Title" className="w-full bg-black/40 text-stone-100 placeholder-stone-500 px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 disabled:opacity-70" />
      <textarea disabled={readOnly} value={v.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Notes..." rows={2} className="w-full bg-black/40 text-stone-200 placeholder-stone-500 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 resize-none disabled:opacity-70" />
      {!readOnly && <PickerInput type="date" value={v.due_date} onChange={(x) => set({ due_date: x })} placeholder="Date" icon="📅" className="w-full" />}
      {!readOnly && (
        <div className="flex gap-2">
          <PickerInput type="time" value={v.due_time} onChange={(x) => set({ due_time: x })} placeholder="Start" icon="🕐" />
          <PickerInput type="time" value={v.end_time} onChange={(x) => set({ end_time: x })} placeholder="End (optional)" icon="🕒" />
        </div>
      )}
      <select disabled={readOnly} value={v.priority} onChange={(e) => set({ priority: e.target.value })} className="w-full bg-black/40 text-stone-200 text-xs px-2 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 disabled:opacity-70">
        <option value="high">High priority</option>
        <option value="medium">Medium priority</option>
        <option value="low">Low priority</option>
      </select>
      {showListSelect && lists && lists.length > 0 && (
        <select disabled={readOnly} value={v.list || ''} onChange={(e) => set({ list: Number(e.target.value) })} className="w-full bg-black/40 text-stone-200 text-xs px-2 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 disabled:opacity-70">
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      )}
    </div>
  );
}

const emptyTask = (overrides = {}) => ({
  title: '', notes: '', due_date: '', due_time: '', end_time: '', priority: 'medium', list: null,
  ...overrides,
});

function NewTaskForm({ listId, workspaceId, onCreate, canEdit = true }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(emptyTask({ list: listId }));
  if (!canEdit) return null;
  const reset = () => { setData(emptyTask({ list: listId })); setOpen(false); };
  const submit = () => {
    if (!data.title.trim()) return;
    onCreate({
      ...data,
      title: data.title.trim(),
      due_date: data.due_date || null,
      due_time: data.due_time || null,
      end_time: data.end_time || null,
      list: listId,
      workspace: workspaceId,
      completed: false,
      subtasks: [],
    });
    reset();
  };
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full text-stone-300/70 hover:text-stone-100 text-sm py-2 px-3 rounded-xl hover:bg-white/5 transition-all text-left flex items-center gap-2">
        <span className="text-lg leading-none">+</span> Add a card
      </button>
    );
  }
  return (
    <div className="bg-stone-900/85 rounded-2xl p-3 space-y-2 border border-white/10 shadow-xl">
      <TaskFormFields value={data} onChange={setData} />
      <div className="flex gap-2 pt-1">
        <button onClick={submit} className="flex-1 bg-amber-700 hover:bg-amber-600 text-stone-50 font-semibold text-sm py-1.5 rounded-lg">Create</button>
        <button onClick={reset} className="text-stone-400 hover:text-stone-200 text-sm px-3">✕</button>
      </div>
    </div>
  );
}

function TaskModal({ state, lists, members, currentUserId, workspaceId, onClose, onCreate, onUpdate, onDelete, onError, onSubscribe, canEdit = true }) {
  const isEdit = state.mode === 'edit';
  const [data, setData] = useState(emptyTask());

  useEffect(() => {
    if (!state.open) return;
    if (isEdit && state.task) {
      setData({
        title: state.task.title || '',
        notes: state.task.notes || '',
        due_date: state.task.due_date || '',
        due_time: state.task.due_time || '',
        end_time: state.task.end_time || '',
        priority: state.task.priority || 'medium',
        list: state.task.list ?? lists[0]?.id ?? null,
      });
    } else {
      setData(emptyTask({
        due_date: state.date || '',
        list: state.listId ?? lists[0]?.id ?? null,
      }));
    }
  }, [state.open, state.mode, state.task?.id]);

  if (!state.open) return null;

  const save = () => {
    if (!data.title.trim()) return;
    const payload = {
      ...data,
      title: data.title.trim(),
      due_date: data.due_date || null,
      due_time: data.due_time || null,
      end_time: data.end_time || null,
      workspace: workspaceId,
    };
    if (isEdit) onUpdate(state.task.id, payload);
    else onCreate({ ...payload, completed: false, subtasks: [] });
    if (!isEdit) onClose();
  };

  const remove = () => {
    if (!isEdit) return;
    if (window.confirm('Delete this task?')) {
      onDelete(state.task.id);
      onClose();
    }
  };

  return (
    <div className={MODAL_OVERLAY} onClick={onClose}>
      <div className={`${MODAL_CARD} md:max-w-lg`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-amber-100">{isEdit ? 'Edit task' : 'New task'}</h3>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-200">✕</button>
        </div>
        <TaskFormFields value={data} onChange={setData} lists={lists} showListSelect readOnly={!canEdit} />
        <div className="flex gap-2 pt-3">
          {canEdit && (
            <button onClick={save} className="flex-1 bg-amber-700 hover:bg-amber-600 text-stone-50 font-semibold text-sm py-2 rounded-lg">
              {isEdit ? 'Save' : 'Create'}
            </button>
          )}
          {canEdit && isEdit && (
            <button onClick={remove} className="bg-red-900/60 hover:bg-red-800 text-red-100 text-sm px-3 py-2 rounded-lg">Delete</button>
          )}
          <button onClick={onClose} className="text-stone-400 hover:text-stone-200 text-sm px-3 ml-auto">Close</button>
        </div>

        {isEdit && state.task?.id && (
          <>
            {canEdit && <CoverPicker task={state.task} onUpdate={onUpdate} onError={onError} />}
            <TaskDetails task={state.task} members={members} currentUserId={currentUserId} onError={onError} onSubscribe={onSubscribe} canEdit={canEdit} />
          </>
        )}
      </div>
    </div>
  );
}

function Column({ list, tasks, workspaceId, onCreateTask, onUpdate, onDelete, onDeleteList, onEdit, onError, canEdit = true }) {
  const c = LIST_COLORS[list.color] || LIST_COLORS.stone;
  return (
    <div className="w-[85vw] md:w-[300px] md:min-w-[300px] md:max-w-[300px] shrink-0 snap-center md:snap-align-none flex flex-col gap-3 self-start max-h-full overflow-y-auto pr-1">
      <div className={`${c.header} rounded-2xl px-4 py-3 shadow-lg flex items-center justify-between border border-white/5 group/col shrink-0`}>
        <h2 className={`font-bold ${c.accent}`}>{list.name}</h2>
        <div className="flex items-center gap-2">
          <span className="bg-black/40 text-stone-100 text-xs px-2.5 py-0.5 rounded-full">{tasks.length}</span>
          {canEdit && <button onClick={() => onDeleteList(list.id)} className="md:opacity-0 md:group-hover/col:opacity-100 text-stone-200/70 hover:text-red-400 text-sm">✕</button>}
        </div>
      </div>
      <div className="space-y-3">
        {tasks.map((t) => <TaskCard key={t.id} task={t} onUpdate={onUpdate} onDelete={onDelete} onEdit={onEdit} onError={onError} canEdit={canEdit} />)}
      </div>
      <NewTaskForm listId={list.id} workspaceId={workspaceId} onCreate={onCreateTask} canEdit={canEdit} />
    </div>
  );
}

function AddListForm({ onCreate, atLimit, canEdit = true }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState('amber');
  if (!canEdit) return null;
  if (atLimit) {
    return <div className="w-[85vw] md:w-[260px] shrink-0 snap-center md:snap-align-none text-stone-500 text-xs italic px-3 py-2">Max {MAX_LISTS} lists reached</div>;
  }
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-[85vw] md:w-[260px] shrink-0 snap-center md:snap-align-none h-fit text-stone-300/70 hover:text-stone-100 bg-black/30 hover:bg-black/40 text-sm py-3 px-4 rounded-2xl border border-dashed border-white/15 hover:border-amber-600/40 transition-all flex items-center gap-2">
        <span className="text-lg">+</span> Add list
      </button>
    );
  }
  const submit = () => {
    if (!name.trim()) return;
    onCreate({ name: name.trim(), color });
    setName(''); setColor('amber'); setOpen(false);
  };
  return (
    <div className="w-[85vw] md:w-[260px] shrink-0 snap-center md:snap-align-none bg-stone-900/85 rounded-2xl p-3 border border-white/10 space-y-2 h-fit">
      <input autoFocus type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="List name" maxLength={50} className="w-full bg-black/40 text-stone-100 placeholder-stone-500 px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60 text-sm" />
      <div className="flex flex-wrap gap-1.5">
        {COLOR_KEYS.map((k) => (
          <button key={k} type="button" onClick={() => setColor(k)} className={`w-6 h-6 rounded-full ${LIST_COLORS[k].swatch} transition-all ${color === k ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'}`} />
        ))}
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={submit} className="flex-1 bg-amber-700 hover:bg-amber-600 text-stone-50 font-semibold text-sm py-1.5 rounded-lg">Create</button>
        <button onClick={() => { setOpen(false); setName(''); }} className="text-stone-400 hover:text-stone-200 text-sm px-3">✕</button>
      </div>
    </div>
  );
}

function PlannerContent({ tasks, onSelectTask }) {
  const today = todayIso();
  const todays = tasks.filter((t) => t.due_date === today);
  const allDay = todays.filter((t) => !t.due_time);
  const scheduled = todays.filter((t) => t.due_time).sort((a, b) => a.due_time.localeCompare(b.due_time));
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-amber-100">Today's Planner</h3>
        <span className="text-xs text-stone-400">{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
      </div>
      {allDay.length > 0 && (
        <div className="mb-4 space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">All day</div>
          {allDay.map((t) => {
            const prio = PRIORITIES[t.priority] || PRIORITIES.medium;
            return (
              <div key={t.id} onClick={() => onSelectTask?.(t)} className={`text-sm bg-stone-800/60 px-2 py-1.5 rounded-lg border-l-2 ${prio.border} cursor-pointer hover:bg-stone-800/90`}>
                <span className={t.completed ? 'line-through text-stone-500' : 'text-stone-200'}>{t.title}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="space-y-1">
        {hours.map((h) => {
          const hh = String(h).padStart(2, '0');
          const slot = scheduled.filter((t) => t.due_time?.startsWith(hh));
          return (
            <div key={h} className="flex gap-2">
              <div className="w-12 text-xs text-stone-500 pt-1.5 font-mono">{hh}:00</div>
              <div className="flex-1 min-h-[28px] border-l border-white/10 pl-2 space-y-1">
                {slot.map((t) => {
                  const prio = PRIORITIES[t.priority] || PRIORITIES.medium;
                  return (
                    <div key={t.id} onClick={() => onSelectTask?.(t)} className={`text-xs bg-stone-800/70 px-2 py-1 rounded-md border-l-2 ${prio.border} cursor-pointer hover:bg-stone-800`}>
                      <span className={t.completed ? 'line-through text-stone-500' : 'text-stone-200'}>
                        {timeRange(t.due_time, t.end_time)} · {t.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function DailyPlanner({ tasks, onSelectTask, mobileOpen, onMobileClose }) {
  return (
    <>
      {createPortal(
        <>
          <div
            className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden transition-opacity ${mobileOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            onClick={onMobileClose}
          />
          <aside
            className={`fixed top-0 left-0 bottom-0 w-[85vw] max-w-[320px] z-50 bg-stone-950 p-4 overflow-y-auto md:hidden transform transition-transform duration-300 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
          >
            <button
              onClick={onMobileClose}
              className="text-stone-400 hover:text-stone-200 mb-3 text-sm flex items-center gap-2"
            >
              ✕ Close
            </button>
            <PlannerContent tasks={tasks} onSelectTask={(t) => { onSelectTask?.(t); onMobileClose?.(); }} />
          </aside>
        </>,
        document.body
      )}

      <aside className="hidden md:flex md:flex-col w-[280px] shrink-0 bg-black/30 backdrop-blur-md rounded-2xl border border-white/5 p-4 self-start max-h-full overflow-y-auto">
        <PlannerContent tasks={tasks} onSelectTask={onSelectTask} />
      </aside>
    </>
  );
}

function MonthlyCalendar({ tasks, onSelectDate, onSelectTask }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const monthLabel = cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const firstDay = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalDays = lastDay.getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(d);
  const tasksByDate = useMemo(() => {
    const map = {};
    for (const t of tasks) {
      if (!t.due_date) continue;
      (map[t.due_date] ||= []).push(t);
    }
    return map;
  }, [tasks]);
  const today = todayIso();
  const dayKey = (d) => `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return (
    <div className="flex-1 bg-black/30 backdrop-blur-md rounded-2xl border border-white/5 p-3 md:p-5 flex flex-col h-full overflow-hidden min-w-0">
      <div className="flex items-center justify-between mb-4 shrink-0">
        <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="text-stone-300 hover:text-stone-100 px-2 md:px-3 py-1 rounded-lg hover:bg-white/5 text-sm">‹ Prev</button>
        <h3 className="font-bold text-amber-100 text-base md:text-lg">{monthLabel}</h3>
        <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="text-stone-300 hover:text-stone-100 px-2 md:px-3 py-1 rounded-lg hover:bg-white/5 text-sm">Next ›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-2 shrink-0">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="text-center text-[10px] uppercase tracking-wider text-stone-500 font-semibold py-1">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 flex-1 auto-rows-fr min-h-0">
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const k = dayKey(d);
          const list = tasksByDate[k] || [];
          const isToday = k === today;
          return (
            <div key={i} onClick={() => onSelectDate?.(k)} className={`rounded-lg p-1 md:p-1.5 border cursor-pointer overflow-hidden flex flex-col ${isToday ? 'bg-amber-900/30 border-amber-600/40' : 'bg-stone-900/40 border-white/5'} hover:bg-stone-900/70 transition-all group/day`}>
              <div className="flex items-center justify-between mb-1 shrink-0">
                <span className={`text-xs font-bold ${isToday ? 'text-amber-200' : 'text-stone-300'}`}>{d}</span>
                <span className="opacity-0 group-hover/day:opacity-100 text-stone-400 text-xs">+</span>
              </div>
              <div className="space-y-0.5 overflow-hidden flex-1 min-h-0">
                {list.slice(0, 4).map((t) => {
                  const prio = PRIORITIES[t.priority] || PRIORITIES.medium;
                  const range = timeRange(t.due_time, t.end_time);
                  return (
                    <div key={t.id} onClick={(e) => { e.stopPropagation(); onSelectTask?.(t); }} className={`text-[10px] truncate px-1.5 py-0.5 rounded bg-stone-800/80 border-l-2 ${prio.border} hover:bg-stone-700`}>
                      <span className={t.completed ? 'line-through text-stone-500' : 'text-stone-200'}>
                        {range && <span className="text-stone-400 mr-1">{range}</span>}
                        {t.title}
                      </span>
                    </div>
                  );
                })}
                {list.length > 4 && <div className="text-[9px] text-stone-500">+{list.length - 4} more</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BoardView({ lists, tasksByList, workspaceId, onCreateTask, onUpdateTask, onDeleteTask, onCreateList, onDeleteList, onEditTask, onError, canEdit = true }) {
  return (
    <div className="flex gap-4 md:gap-6 overflow-x-auto pb-2 flex-1 h-full min-w-0 snap-x snap-mandatory md:snap-none">
      {lists.map((l) => (
        <Column
          key={l.id}
          list={l}
          tasks={tasksByList[l.id] || []}
          workspaceId={workspaceId}
          onCreateTask={onCreateTask}
          onUpdate={onUpdateTask}
          onDelete={onDeleteTask}
          onDeleteList={onDeleteList}
          onEdit={onEditTask}
          onError={onError}
          canEdit={canEdit}
        />
      ))}
      <AddListForm onCreate={onCreateList} atLimit={lists.length >= MAX_LISTS} canEdit={canEdit} />
    </div>
  );
}

function WorkspaceSwitcher({ workspaces, currentId, onSelect, onCreate, onDelete, onOpenSettings, onOpenInvite, canEdit = true }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const current = workspaces.find((w) => w.id === currentId);
  const isOnly = workspaces.length <= 1;

  const submit = async () => {
    if (!newName.trim()) return;
    await onCreate({ name: newName.trim() });
    setNewName(''); setCreating(false); setOpen(false);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await onDelete(pendingDelete.id);
    setPendingDelete(null);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs md:text-sm font-semibold px-2 md:px-3 py-2 rounded-xl border border-white/10 flex items-center gap-1 md:gap-2"
      >
        <span className="text-amber-300">⌂</span>
        <span className="max-w-[80px] md:max-w-[160px] truncate">{current?.name || 'Workspace'}</span>
        <span className="text-stone-400 text-xs">▾</span>
      </button>

      {open && (
        <div className="absolute top-full mt-2 left-0 bg-stone-950 border border-white/10 rounded-xl shadow-2xl min-w-[260px] md:min-w-[280px] z-50 overflow-hidden">
          {workspaces.length > 0 && (
            <div className="max-h-60 overflow-y-auto">
              {workspaces.map((w) => (
                <div
                  key={w.id}
                  className={`group/ws flex items-center hover:bg-stone-800 ${w.id === currentId ? 'text-amber-300' : 'text-stone-200'}`}
                >
                  <button
                    onClick={() => { onSelect(w.id); setOpen(false); }}
                    className="flex-1 text-left px-3 py-2 text-sm flex items-center gap-2 min-w-0"
                  >
                    <span className="truncate flex-1">{w.name}</span>
                    {w.id === currentId && <span className="text-xs">✓</span>}
                  </button>
                  {canEdit && (
                    <button
                      onClick={(e) => { e.stopPropagation(); if (!isOnly) setPendingDelete(w); }}
                      disabled={isOnly}
                      title={isOnly ? 'You must keep at least one workspace' : 'Delete workspace'}
                      className={`px-2 py-2 text-sm transition-opacity ${isOnly ? 'opacity-20 cursor-not-allowed' : 'md:opacity-0 md:group-hover/ws:opacity-100 text-red-400 hover:text-red-300 hover:bg-red-900/30'}`}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className={`${workspaces.length > 0 ? 'border-t border-white/10' : ''} p-2 space-y-1 bg-stone-950`}>
            {creating ? (
              <div className="flex gap-1.5">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  placeholder="Workspace name"
                  className="flex-1 bg-black/40 text-stone-100 text-xs px-2 py-1.5 rounded-md border border-white/10 focus:outline-none focus:border-amber-600/60"
                />
                <button onClick={submit} className="bg-amber-700 hover:bg-amber-600 text-stone-50 text-xs px-2 rounded-md">OK</button>
                <button onClick={() => { setCreating(false); setNewName(''); }} className="text-stone-400 text-xs px-1">✕</button>
              </div>
            ) : (
              <button onClick={() => setCreating(true)} className="w-full text-left text-xs text-stone-300 hover:text-stone-100 px-1 py-1">+ New workspace</button>
            )}
            {current && canEdit && (
              <>
                <button onClick={() => { onOpenInvite(); setOpen(false); }} className="w-full text-left text-xs text-stone-300 hover:text-stone-100 px-1 py-1">Invite member</button>
                <button onClick={() => { onOpenSettings(); setOpen(false); }} className="w-full text-left text-xs text-stone-300 hover:text-stone-100 px-1 py-1">Workspace settings</button>
              </>
            )}
          </div>
        </div>
      )}

      {pendingDelete && createPortal(
        <div className={MODAL_OVERLAY} onClick={() => setPendingDelete(null)}>
          <div className={MODAL_CARD} onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-amber-100 text-lg mb-2">Delete workspace?</h3>
            <p className="text-sm text-stone-300 mb-4">
              Are you sure you want to delete <span className="font-semibold text-amber-200">"{pendingDelete.name}"</span>? All its lists, cards, comments and attachments will be permanently removed. This action cannot be undone.
            </p>
            <div className="flex gap-2">
              <button onClick={confirmDelete} className="flex-1 bg-red-700 hover:bg-red-600 text-stone-50 font-semibold text-sm py-2 rounded-lg">Yes, delete</button>
              <button onClick={() => setPendingDelete(null)} className="flex-1 bg-stone-800 hover:bg-stone-700 text-stone-100 text-sm py-2 rounded-lg">Cancel</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function InviteMemberModal({ open, workspaceId, onClose, onError, onInvited }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async () => {
    if (!email.trim()) return;
    setBusy(true);
    try {
      const res = await inviteMember(workspaceId, { email: email.trim(), role });
      onInvited?.(res.data);
      setEmail(''); setRole('editor');
      onClose();
    } catch (err) {
      onError?.(err.message || 'Failed to invite member');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={MODAL_OVERLAY} onClick={onClose}>
      <div className={MODAL_CARD} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-amber-100">Invite member</h3>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-200">✕</button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Email</label>
            <input autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="member@example.com" className="w-full bg-black/40 text-stone-100 placeholder-stone-500 px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className="w-full bg-black/40 text-stone-200 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60">
              {ROLES.map((r) => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
            </select>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={submit} disabled={busy} className="flex-1 bg-amber-700 hover:bg-amber-600 disabled:opacity-50 text-stone-50 font-semibold text-sm py-2 rounded-lg">
              {busy ? 'Sending...' : 'Send invite'}
            </button>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-200 text-sm px-3">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WorkspaceSettingsModal({ open, workspace, onClose, onSave, onError }) {
  const [name, setName] = useState('');
  const [slack, setSlack] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (workspace) {
      setName(workspace.name || '');
      setSlack(workspace.slack_webhook_url || '');
    }
  }, [workspace?.id]);

  if (!open || !workspace) return null;

  const save = async () => {
    setBusy(true);
    try {
      await onSave({ name: name.trim(), slack_webhook_url: slack.trim() });
      onClose();
    } catch (err) {
      onError?.(err.message || 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={MODAL_OVERLAY} onClick={onClose}>
      <div className={MODAL_CARD} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-amber-100">Workspace settings</h3>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-200">✕</button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-black/40 text-stone-100 px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-400 font-semibold mb-1">Slack Webhook URL</label>
            <input type="url" value={slack} onChange={(e) => setSlack(e.target.value)} placeholder="https://hooks.slack.com/services/..." className="w-full bg-black/40 text-stone-100 placeholder-stone-500 text-sm px-3 py-2 rounded-lg border border-white/10 focus:outline-none focus:border-amber-600/60" />
            <p className="text-[10px] text-stone-500 mt-1">Mentions in comments will be sent here.</p>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={save} disabled={busy} className="flex-1 bg-amber-700 hover:bg-amber-600 disabled:opacity-50 text-stone-50 font-semibold text-sm py-2 rounded-lg">
              {busy ? 'Saving...' : 'Save'}
            </button>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-200 text-sm px-3">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TaskBoard() {
  const [workspaces, setWorkspaces] = useState([]);
  const [workspaceId, setWorkspaceId] = useState(() => {
    const saved = localStorage.getItem('current_workspace_id');
    return saved ? Number(saved) : null;
  });
  const [members, setMembers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [lists, setLists] = useState([]);
  const [view, setView] = useState('board');
  const [errorMsg, setErrorMsg] = useState('');
  const [modal, setModal] = useState({ open: false, mode: 'create', task: null, date: null, listId: null });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userSettingsOpen, setUserSettingsOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const seedingRef = useRef(new Set());
  const wsListenersRef = useRef(new Set());

  useEffect(() => {
    const token = localStorage.getItem('access');
    if (!token) return;
    try { setCurrentUser(jwtDecode(token)); } catch {}
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await getAllWorkspaces();
        let list = res.data || [];
        if (list.length === 0) {
          try {
            const wRes = await createWorkspace({ name: 'My Workspace' });
            list = [wRes.data];
          } catch (e) {
            setErrorMsg(e.message || 'Failed to create default workspace');
          }
        }
        setWorkspaces(list);
        const stored = workspaceId;
        if (!stored && list.length > 0) {
          setWorkspaceId(list[0].id);
          localStorage.setItem('current_workspace_id', String(list[0].id));
        } else if (stored && !list.find((w) => w.id === stored) && list.length > 0) {
          setWorkspaceId(list[0].id);
          localStorage.setItem('current_workspace_id', String(list[0].id));
        }
      } catch (error) {
        setErrorMsg(error.message || 'Failed to load workspaces');
      }
    })();
  }, []);

  useEffect(() => {
    if (!workspaceId) return;
    (async () => {
      try {
        const [tRes, lRes, mRes] = await Promise.all([
          getAllTasks(workspaceId),
          getAllLists(workspaceId),
          getWorkspaceMembers(workspaceId).catch(() => ({ data: [] })),
        ]);
        setTasks(tRes.data || []);
        let loaded = (lRes.data || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        setMembers(mRes.data || []);
        if (loaded.length === 0 && !seedingRef.current.has(workspaceId)) {
          seedingRef.current.add(workspaceId);
          const defaults = [
            { name: 'Today',     color: 'amber',   position: 0, workspace: workspaceId },
            { name: 'This Week', color: 'emerald', position: 1, workspace: workspaceId },
          ];
          const created = [];
          for (const d of defaults) {
            try {
              const r = await createList(d);
              created.push(r.data);
            } catch {}
          }
          loaded = created;
        }
        setLists(loaded);
      } catch (error) {
        setErrorMsg(error.message || 'Failed to load workspace data');
      }
    })();
  }, [workspaceId]);

  const handleWsEvent = useCallback((msg) => {
    const { event, data: payload } = msg;
    switch (event) {
      case 'task.created':
        setTasks((prev) => prev.find((t) => t.id === payload.id) ? prev : [...prev, payload]);
        break;
      case 'task.updated':
      case 'task.moved':
        setTasks((prev) => prev.map((t) => (t.id === payload.id ? { ...t, ...payload } : t)));
        break;
      case 'task.deleted':
        setTasks((prev) => prev.filter((t) => t.id !== payload.id));
        break;
      case 'list.created':
        setLists((prev) => prev.find((l) => l.id === payload.id) ? prev : [...prev, payload]);
        break;
      case 'list.updated':
        setLists((prev) => prev.map((l) => (l.id === payload.id ? { ...l, ...payload } : l)));
        break;
      case 'list.deleted':
        setLists((prev) => prev.filter((l) => l.id !== payload.id));
        setTasks((prev) => prev.filter((t) => t.list !== payload.id));
        break;
      case 'member.joined':
        setMembers((prev) => prev.find((m) => m.id === payload.id) ? prev : [...prev, payload]);
        break;
      case 'member.left':
        setMembers((prev) => prev.filter((m) => m.id !== payload.id));
        break;
      case 'comment.created':
      case 'comment.deleted':
      case 'attachment.created':
      case 'attachment.deleted':
        wsListenersRef.current.forEach((fn) => fn(event, payload));
        break;
      default:
        break;
    }
  }, []);

  const subscribeWs = useCallback((fn) => {
    wsListenersRef.current.add(fn);
    return () => wsListenersRef.current.delete(fn);
  }, []);

  useWorkspaceSocket(workspaceId, handleWsEvent);

  const handleCreateTask = async (payload) => {
    try {
      const res = await createTask({ ...payload, workspace: workspaceId });
      setTasks((prev) => prev.find((t) => t.id === res.data.id) ? prev : [...prev, res.data]);
    } catch (error) { setErrorMsg(error.message || 'Failed to create task'); }
  };

  const handleUpdateTask = async (id, patch) => {
    const snapshot = tasks;
    setTasks((cur) => cur.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      const res = await updateTask(id, patch);
      setTasks((cur) => cur.map((t) => (t.id === id ? res.data : t)));
      setModal((m) => (m.open && m.task?.id === id ? { ...m, task: res.data } : m));
    } catch (error) {
      setTasks(snapshot);
      setErrorMsg(error.message || 'Failed to update task');
    }
  };

  const handleDeleteTask = async (id) => {
    try {
      await deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (error) { setErrorMsg(error.message || 'Failed to delete task'); }
  };

  const handleCreateList = async (payload) => {
    if (lists.length >= MAX_LISTS) return;
    try {
      const res = await createList({ ...payload, position: lists.length, workspace: workspaceId });
      setLists((prev) => prev.find((l) => l.id === res.data.id) ? prev : [...prev, res.data]);
    } catch (error) { setErrorMsg(error.message || 'Failed to create list'); }
  };

  const handleDeleteList = async (id) => {
    if (!window.confirm('Delete this list and all its tasks?')) return;
    try {
      await deleteList(id);
      setLists((prev) => prev.filter((l) => l.id !== id));
      setTasks((prev) => prev.filter((t) => t.list !== id));
    } catch (error) { setErrorMsg(error.message || 'Failed to delete list'); }
  };

  const handleSelectWorkspace = (id) => {
    setWorkspaceId(id);
    localStorage.setItem('current_workspace_id', String(id));
  };

  const handleCreateWorkspace = async (payload) => {
    try {
      const res = await createWorkspace(payload);
      setWorkspaces((prev) => [...prev, res.data]);
      handleSelectWorkspace(res.data.id);
    } catch (error) { setErrorMsg(error.message || 'Failed to create workspace'); }
  };

  const handleDeleteWorkspace = async (id) => {
    if (workspaces.length <= 1) {
      setErrorMsg('You must keep at least one workspace.');
      return;
    }
    try {
      await deleteWorkspace(id);
      const remaining = workspaces.filter((w) => w.id !== id);
      setWorkspaces(remaining);
      if (workspaceId === id && remaining.length > 0) {
        const next = remaining[0].id;
        setWorkspaceId(next);
        localStorage.setItem('current_workspace_id', String(next));
      }
    } catch (error) {
      setErrorMsg(error.message || 'Failed to delete workspace');
    }
  };

  const handleSaveWorkspaceSettings = async (patch) => {
    const res = await updateWorkspace(workspaceId, patch);
    setWorkspaces((prev) => prev.map((w) => (w.id === workspaceId ? res.data : w)));
  };

  const handleLogout = () => {
    localStorage.removeItem('access');
    localStorage.removeItem('refresh');
    window.location.href = '/login';
  };

  const openCreate = (date, listId) => setModal({ open: true, mode: 'create', task: null, date, listId });
  const openEdit = (task) => setModal({ open: true, mode: 'edit', task, date: null, listId: null });
  const closeModal = () => setModal({ open: false, mode: 'create', task: null, date: null, listId: null });

  const tasksByList = useMemo(() => {
    const map = {};
    for (const l of lists) map[l.id] = [];
    for (const t of tasks) {
      if (map[t.list]) map[t.list].push(t);
    }
    return map;
  }, [tasks, lists]);

  const currentWorkspace = workspaces.find((w) => w.id === workspaceId);
  const canEdit = currentWorkspace?.my_role !== 'viewer';

  return (
    <div className="h-screen bg-gradient-to-br from-amber-950 via-stone-900 to-emerald-950 text-stone-100 p-3 md:p-6 relative flex flex-col overflow-hidden">
      <div
        className="absolute inset-0 opacity-[0.05] pointer-events-none mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      <nav className="relative z-30 grid grid-cols-3 items-center mb-4 md:mb-6 bg-black/40 backdrop-blur-md p-3 md:p-4 rounded-2xl border border-white/5 shrink-0 gap-2">
        <div className="flex items-center gap-2 md:gap-3">
          <button
            onClick={() => setDrawerOpen(true)}
            className="md:hidden text-stone-200 hover:text-amber-200 text-2xl px-1"
            aria-label="Open menu"
          >
            ☰
          </button>
          <div className="bg-black/40 rounded-xl p-1 flex border border-white/10">
            <button
              onClick={() => setView('board')}
              className={`px-2 md:px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${view === 'board' ? 'bg-amber-700 text-stone-50' : 'text-stone-400 hover:text-stone-200'}`}
            >
              Board
            </button>
            <button
              onClick={() => setView('calendar')}
              className={`px-2 md:px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${view === 'calendar' ? 'bg-amber-700 text-stone-50' : 'text-stone-400 hover:text-stone-200'}`}
            >
              Calendar
            </button>
          </div>
          <div className="hidden sm:block">
            <WorkspaceSwitcher
              workspaces={workspaces}
              currentId={workspaceId}
              onSelect={handleSelectWorkspace}
              onCreate={handleCreateWorkspace}
              onDelete={handleDeleteWorkspace}
              onOpenInvite={() => setInviteOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              canEdit={canEdit}
            />
          </div>
        </div>
        <div className="flex items-center justify-center gap-1 md:gap-2 min-w-0">
          <span className="text-xl md:text-2xl">🌿</span>
          <h1 className="text-lg md:text-3xl font-black italic tracking-tight text-amber-100 truncate">ZenBoard</h1>
        </div>
        <div className="flex justify-end items-center gap-2 md:gap-3">
          {members.length > 0 && (
            <div className="hidden md:flex -space-x-2">
              {members.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  title={`${m.username} (${m.role})`}
                  className="w-8 h-8 rounded-full bg-amber-800 border-2 border-stone-900 flex items-center justify-center text-xs font-bold text-amber-100"
                >
                  {(m.username || '?').charAt(0).toUpperCase()}
                </div>
              ))}
              {members.length > 4 && (
                <div className="w-8 h-8 rounded-full bg-stone-700 border-2 border-stone-900 flex items-center justify-center text-[10px] font-bold text-stone-200">
                  +{members.length - 4}
                </div>
              )}
            </div>
          )}
          <button onClick={() => setUserSettingsOpen(true)} title="Settings" className="bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-sm px-2 md:px-3 py-1.5 md:py-2 rounded-xl border border-white/10 transition-all">
            ⚙
          </button>
          <button onClick={handleLogout} className="bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs md:text-sm px-2 md:px-4 py-1.5 md:py-2 rounded-xl border border-white/10 transition-all">
            Logout
          </button>
        </div>
      </nav>

      {errorMsg && (
        <div className="relative bg-red-900/70 text-red-100 px-4 py-2 rounded-xl mb-4 flex justify-between border border-red-500/30 shrink-0">
          <span className="text-sm">{errorMsg}</span>
          <button onClick={() => setErrorMsg('')}>✕</button>
        </div>
      )}

      <div className="relative flex gap-4 md:gap-6 items-stretch flex-1 min-h-0">
        <DailyPlanner
          tasks={tasks}
          onSelectTask={openEdit}
          mobileOpen={drawerOpen}
          onMobileClose={() => setDrawerOpen(false)}
        />
        {view === 'board' ? (
          <BoardView
            lists={lists}
            tasksByList={tasksByList}
            workspaceId={workspaceId}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onCreateList={handleCreateList}
            onDeleteList={handleDeleteList}
            onEditTask={openEdit}
            onError={setErrorMsg}
            canEdit={canEdit}
          />
        ) : (
          <MonthlyCalendar
            tasks={tasks}
            onSelectDate={(d) => canEdit && openCreate(d, lists[0]?.id)}
            onSelectTask={openEdit}
          />
        )}
      </div>

      <TaskModal
        state={modal}
        lists={lists}
        members={members}
        currentUserId={currentUser?.user_id ?? currentUser?.id}
        workspaceId={workspaceId}
        onClose={closeModal}
        onCreate={handleCreateTask}
        onUpdate={handleUpdateTask}
        onDelete={handleDeleteTask}
        onError={setErrorMsg}
        onSubscribe={subscribeWs}
        canEdit={canEdit}
      />

      <InviteMemberModal
        open={inviteOpen}
        workspaceId={workspaceId}
        onClose={() => setInviteOpen(false)}
        onError={setErrorMsg}
        onInvited={(m) => setMembers((prev) => [...prev, m])}
      />

      <WorkspaceSettingsModal
        open={settingsOpen}
        workspace={currentWorkspace}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveWorkspaceSettings}
        onError={setErrorMsg}
      />

      <SettingsModal
        open={userSettingsOpen}
        onClose={() => setUserSettingsOpen(false)}
        onError={setErrorMsg}
      />
    </div>
  );
}

function App() {
  const [authState, setAuthState] = useState('checking');

  useEffect(() => {
    const token = localStorage.getItem('access');
    if (!token) { setAuthState('guest'); return; }
    getAllTasks()
      .then(() => setAuthState('authed'))
      .catch(() => {
        localStorage.removeItem('access');
        localStorage.removeItem('refresh');
        setAuthState('guest');
      });
  }, []);

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-950 via-stone-900 to-emerald-950 flex items-center justify-center text-stone-300">
        Checking session...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/" element={authState === 'authed' ? <TaskBoard /> : <Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;