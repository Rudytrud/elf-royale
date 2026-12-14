// Horizontal scroller with edge-fade masks and chevron buttons that appear only
// when there is more content in that direction (visible scroll affordance).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

export function ScrollRow({ children, className = '', label, center }: { children: ReactNode; className?: string; label?: string; center?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  const update = useCallback(() => {
    const el = ref.current; if (!el) return;
    setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (center) { const a = el.querySelector<HTMLElement>(center); if (a) el.scrollLeft = a.offsetLeft - el.clientWidth / 2 + a.clientWidth / 2; }
    update();
    const ro = new ResizeObserver(update); ro.observe(el);
    return () => ro.disconnect();
  }, [update, center]);
  const go = (d: number) => ref.current?.scrollBy({ left: d * Math.max(120, (ref.current?.clientWidth ?? 300) * 0.7), behavior: 'smooth' });
  return (
    <div className={`srow ${edge.l ? 'is-l' : ''} ${edge.r ? 'is-r' : ''} ${className}`}>
      <div ref={ref} className="srow__track" onScroll={update} aria-label={label}>{children}</div>
      {edge.l && <button type="button" className="srow__btn srow__btn--l" aria-label="Scroll left" onClick={() => go(-1)}><Icon name="chevronLeft" size={16} /></button>}
      {edge.r && <button type="button" className="srow__btn srow__btn--r" aria-label="Scroll right" onClick={() => go(1)}><Icon name="chevronRight" size={16} /></button>}
    </div>
  );
}
