import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from './api';

export function OriginalPhotoViewer({ item, onClose, closeLabel = '返回照片與備註' }) {
  const root = useRef(null), viewport = useRef(null), image = useRef(null), drag = useRef(null);
  const pointers = useRef(new Map()), pinch = useRef(null), anchor = useRef(null);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(null), [failed, setFailed] = useState(false);
  const fit = natural.width ? Math.min(1, Math.max(1, box.width - 32) / natural.width,
    Math.max(1, box.height - 32) / natural.height) : 1;
  const scale = zoom ?? fit;
  const clampZoom = value => Math.max(Math.min(fit, 0.1), Math.min(4, value));
  const changeZoom = factor => {
    const node = viewport.current, bounds = image.current?.getBoundingClientRect(), area = node.getBoundingClientRect();
    if (bounds) anchor.current = { x: (area.left + node.clientWidth / 2 - bounds.left) / scale,
      y: (area.top + node.clientHeight / 2 - bounds.top) / scale, vx: node.clientWidth / 2, vy: node.clientHeight / 2 };
    setZoom(clampZoom(scale * factor));
  };
  useEffect(() => {
    const previous = document.activeElement;
    root.current.focus();
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(viewport.current);
    return () => { observer.disconnect(); previous?.focus(); };
  }, []);
  useLayoutEffect(() => {
    const node = viewport.current;
    const point = anchor.current, bounds = image.current?.getBoundingClientRect(), area = node.getBoundingClientRect();
    if (point && bounds) {
      node.scrollLeft = bounds.left - area.left + node.scrollLeft + point.x * scale - point.vx;
      node.scrollTop = bounds.top - area.top + node.scrollTop + point.y * scale - point.vy;
    } else {
      node.scrollLeft = Math.max(0, (node.scrollWidth - node.clientWidth) / 2);
      node.scrollTop = Math.max(0, (node.scrollHeight - node.clientHeight) / 2);
    }
    anchor.current = null;
  }, [scale, natural.width, natural.height]);
  const pointerDown = event => {
    if (event.button !== 0 || !natural.width) return;
    const node = event.currentTarget;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    node.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, left: node.scrollLeft, top: node.scrollTop };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], bounds = image.current.getBoundingClientRect();
      pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), scale,
        x: ((a.x + b.x) / 2 - bounds.left) / scale, y: ((a.y + b.y) / 2 - bounds.top) / scale };
      drag.current = null;
    }
  };
  const pointerMove = event => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], area = event.currentTarget.getBoundingClientRect();
      anchor.current = { x: pinch.current.x, y: pinch.current.y, vx: (a.x + b.x) / 2 - area.left, vy: (a.y + b.y) / 2 - area.top };
      setZoom(clampZoom(pinch.current.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.distance));
    } else if (drag.current) {
      event.currentTarget.scrollLeft = drag.current.left - event.clientX + drag.current.x;
      event.currentTarget.scrollTop = drag.current.top - event.clientY + drag.current.y;
    }
  };
  const pointerEnd = event => {
    pointers.current.delete(event.pointerId); pinch.current = null; drag.current = null; anchor.current = null;
    if (pointers.current.size === 1) {
      const point = [...pointers.current.values()][0];
      drag.current = { x: point.x, y: point.y, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const keyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key === 'Tab') {
      const buttons = [...root.current.querySelectorAll('button:not([disabled])')];
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && [first, root.current].includes(document.activeElement)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  };
  return <section className="original-photo-viewer" role="dialog" aria-modal="true" aria-label={'原圖檢視：' + item.name} ref={root} tabIndex={-1} onKeyDown={keyDown}>
    <header><strong>{item.name}</strong><div className="original-photo-tools">
      <button onClick={() => { anchor.current = null; setZoom(null); }} aria-pressed={zoom === null}>適合視窗</button>
      <button disabled={!natural.width} onClick={() => { anchor.current = null; setZoom(1); }} aria-pressed={zoom === 1}>原圖 100%</button>
      <button disabled={!natural.width || scale <= Math.min(fit, 0.1)} onClick={() => changeZoom(0.8)} aria-label="縮小照片">−</button>
      <span aria-live="polite">{natural.width ? Math.round(scale * 100) + '%' : '載入中…'}</span>
      <button disabled={!natural.width || scale >= 4} onClick={() => changeZoom(1.25)} aria-label="放大照片">＋</button>
      <button onClick={onClose}>{closeLabel}</button>
    </div></header>
    <div className="original-photo-viewport" ref={viewport}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd}>
      {failed ? <p role="alert">原圖無法載入，請返回並確認原始檔仍可存取。</p> : <div className="original-photo-canvas" style={{ width: natural.width ? Math.max(box.width, natural.width * scale + 32) : '100%', height: natural.height ? Math.max(box.height, natural.height * scale + 32) : '100%' }}>
        <img ref={image} src={api.media(item.id, 'original')} alt={item.caption || item.name} draggable={false}
          style={{ width: natural.width ? natural.width * scale : undefined, height: natural.height ? natural.height * scale : undefined }}
          onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} onError={() => setFailed(true)}/>
      </div>}
    </div>
    <footer>{natural.width > 0 && <span>{natural.width} × {natural.height} 像素 · </span>}雙指縮放或拖曳查看細節 · Esc 返回</footer>
  </section>;
}
