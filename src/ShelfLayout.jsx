import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen } from '@phosphor-icons/react/dist/csr/BookOpen';
import { Plus } from '@phosphor-icons/react/dist/csr/Plus';
import { api } from './api';
import { defaultShelfLayout, defaultShelfOrnaments, fitShelfPiece, ornaments } from './shelf-layout';

const clamp = value => Math.max(0, Math.min(1, value));

export function useShelfLayout(decorations, cabinet, onSave, rowCount, columns) {
  const [draft, setDraft] = useState(null);
  const [selectedBook, setSelectedBook] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const drag = useRef(null);
  const bookDrag = useRef(null);
  const suppressBookClick = useRef(false);
  const stored = useMemo(() => ({ ...defaultShelfLayout, ...decorations?.layout }), [decorations?.layout]);
  const layout = draft?.layout ?? stored;
  const [fitted, setFitted] = useState({});
  useLayoutEffect(() => {
    const element = cabinet.current;
    if (!element) return;
    function fit() {
      const rows = [...element.querySelectorAll('.wood-shelf-row')].flatMap(row => {
        const plane = row.querySelector('.shelf-placement');
        if (!plane) return [];
        const bounds = plane.getBoundingClientRect();
        const obstacles = [...row.querySelectorAll('.wood-volume, .blank-volume')].map(book => {
          const box = book.getBoundingClientRect();
          return { left: box.left - bounds.left, right: box.right - bounds.left,
            top: box.top - bounds.top - 10, bottom: box.bottom - bounds.top };
        });
        return [{ width: plane.clientWidth, height: plane.clientHeight, obstacles }];
      });
      const next = {};
      for (const id of Object.keys(layout)) {
        const piece = element.querySelector('[data-shelf-piece="' + id + '"]');
        if (!piece) continue;
        next[id] = fitShelfPiece(rows, layout[id], { width: piece.offsetWidth + 8, height: piece.offsetHeight });
      }
      setFitted(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [cabinet, layout, draft?.ornaments, decorations?.ornaments, draft?.bookSlots, decorations?.bookSlots, rowCount, columns]);
  const choices = draft?.ornaments ?? decorations?.ornaments ?? defaultShelfOrnaments;

  function move(event) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const rows = [...cabinet.current.querySelectorAll('.wood-shelf-row')];
    const row = rows.findIndex(node => {
      const bounds = node.getBoundingClientRect();
      return event.clientY >= bounds.top && event.clientY < bounds.bottom;
    });
    if (row < 0) return;
    const plane = rows[row].querySelector('.shelf-placement').getBoundingClientRect();
    const x = clamp((event.clientX - active.offsetX - plane.left) / Math.max(1, plane.width - active.width - 8));
    const y = clamp((event.clientY - active.offsetY - plane.top) / Math.max(1, plane.height - active.height));
    setDraft(previous => ({ ...previous, layout: { ...previous.layout, [active.id]: { row, x, y } } }));
  }

  function start(event, id) {
    if (!draft || saving || event.button !== 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = {
      id, pointer: event.pointerId, width: event.currentTarget.offsetWidth, height: event.currentTarget.offsetHeight,
      offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
    };
    cabinet.current.setPointerCapture(event.pointerId);
  }

  function nudge(event, id, rowCount) {
    const offsets = { ArrowLeft: [-.04, 0], ArrowRight: [.04, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] };
    const offset = offsets[event.key];
    if (!draft || saving || !offset) return;
    event.preventDefault();
    const position = fitted[id] ?? layout[id];
    const row = event.shiftKey ? Math.max(0, Math.min(rowCount - 1, position.row + Math.sign(offset[1]))) : position.row;
    const x = event.shiftKey ? position.x : clamp(position.x + offset[0]);
    const y = event.shiftKey ? position.y : clamp(position.y + offset[1]);
    setDraft({ ...draft, layout: { ...layout, [id]: { row, x, y } } });
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      await onSave({ ...draft, layout: Object.fromEntries(Object.entries(layout).map(([id, position]) => [id, fitted[id] ?? position])) });
      setDraft(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return {
    editing: !!draft,
    bookSlots: draft?.bookSlots ?? decorations?.bookSlots,
    bookTarget(book, index, slots) {
      if (!draft) return {};
      function place(id, destination) {
        const previous = slots.findIndex(item => item?.id === id);
        if (previous < 0 || previous === destination || destination >= 4096) return;
        const bookSlots = Object.fromEntries(slots.flatMap((item, slot) => item ? [[item.id, slot]] : []));
        const displaced = slots[destination];
        bookSlots[id] = destination;
        if (displaced) bookSlots[displaced.id] = previous;
        setDraft({ ...draft, bookSlots });
        setSelectedBook(null);
      }
      function select() {
        if (suppressBookClick.current) { suppressBookClick.current = false; return; }
        if (saving) return;
        if (selectedBook && selectedBook !== book?.id) place(selectedBook, index);
        else setSelectedBook(selectedBook ? null : book?.id ?? null);
      }
      return {
        className: selectedBook === book?.id ? ' selected-shelf-book' : '',
        onClick: select,
        onPointerDown: book ? event => {
          if (saving || event.button !== 0) return;
          suppressBookClick.current = false;
          bookDrag.current = { id: book.id, pointer: event.pointerId, x: event.clientX, y: event.clientY, place };
          event.currentTarget.setPointerCapture(event.pointerId);
        } : undefined,
        onPointerUp: book ? event => {
          const active = bookDrag.current;
          if (active?.pointer !== event.pointerId) return;
          bookDrag.current = null;
          if (Math.hypot(event.clientX - active.x, event.clientY - active.y) < 6) return;
          event.preventDefault();
          suppressBookClick.current = true;
          setTimeout(() => { suppressBookClick.current = false; }, 0);
          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-book-slot]');
          if (target && cabinet.current.contains(target)) active.place(active.id, Number(target.dataset.bookSlot));
        } : undefined,
        onLostPointerCapture: () => { bookDrag.current = null; },
      };
    },
    cabinetEvents: { onPointerMove: move, onPointerUp: () => { drag.current = null; }, onLostPointerCapture: () => { drag.current = null; } },
    begin: () => { setError(''); setSelectedBook(null); setDraft({ layout: Object.fromEntries(Object.entries(layout).map(([id, position]) => [id, fitted[id] ?? position])), ornaments: choices, bookSlots: decorations?.bookSlots }); },
    controls: draft && <div className="shelf-layout-controls">
      <p>拖曳書本到空書位，或拖到另一本書上交換位置。也可先點書本，再點目的地。相框和擺飾仍可跨層拖曳。</p>
      {choices.map((choice, slot) => <label key={slot}>擺飾 {slot + 1}
        <select value={choice} disabled={saving} onChange={event => setDraft({
          ...draft, ornaments: choices.map((item, index) => index === slot ? event.target.value : item),
        })}>
          <option value="none">不放擺飾</option>
          {ornaments.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>)}
      <button className="text-button" disabled={saving} onClick={() => setDraft(null)}>取消</button>
      <button className="primary" disabled={saving} onClick={save}>{saving ? '儲存中…' : '儲存書櫃佈置'}</button>
      {error && <p role="alert">{error}</p>}
    </div>,
    renderRow(row, rowCount, frameFor, onDecorate) {
      const items = Object.entries(layout)
        .map(([id, position]) => [id, fitted[id] ?? position])
        .filter(([, position]) => Math.min(position.row, rowCount - 1) === row);
      return <div className="shelf-placement">{items.map(([id, position]) => {
        const slot = Number(id.at(-1));
        const frame = id.startsWith('frame');
        const ornament = frame ? null : ornaments.find(item => item.id === choices[slot]);
        if (!frame && !ornament) return null;
        const photo = frame ? frameFor(slot) : null;
        const label = frame ? '相框 ' + (slot + 1) : ornament.label;
        const content = frame ? <>
          <img className="frame-object" src="./assets/shelf-photo-frame.png" alt="" draggable={false}/>
          <span className="frame-opening">{photo
            ? <img src={api.media(photo.id)} alt="" draggable={false}/>
            : <span>放一張<br/>喜歡的照片<Plus size={16}/></span>}</span>
        </> : <img className="shelf-ornament-image" src={ornament.image} alt="" draggable={false}/>;
        const style = { '--shelf-x': position.x, '--shelf-y': position.y, visibility: fitted[id] === null ? 'hidden' : undefined };
        const className = 'shelf-piece ' + (frame ? 'shelf-piece-frame shelf-memory-frame' : 'shelf-piece-ornament');
        if (!draft && !frame) return <div key={id} data-shelf-piece={id} className={className} style={style} role="img" aria-label={label}>{content}</div>;
        return <button key={id} data-shelf-piece={id} className={className} style={style}
          aria-label={draft ? '移動' + label : '更換' + label + ' 的照片'}
          onPointerDown={event => start(event, id)} onKeyDown={event => nudge(event, id, rowCount)}
          onClick={draft ? undefined : () => onDecorate(slot)}>{content}</button>;
      })}</div>;
    },
  };
}
