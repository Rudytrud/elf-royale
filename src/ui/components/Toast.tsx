import { create } from 'zustand';
import { Icon } from './Icon';

interface T { id: number; text: string; tone: 'ok' | 'info' | 'err' }
export const useToasts = create<{ list: T[]; push(text: string, tone?: T['tone']): void; drop(id: number): void }>((set, get) => ({
  list: [],
  push(text, tone = 'ok') {
    const id = Date.now() + Math.random();
    set({ list: [...get().list.slice(-2), { id, text, tone }] });
    setTimeout(() => get().drop(id), 3200);
  },
  drop(id) { set({ list: get().list.filter((t) => t.id !== id) }); },
}));
export const toast = (text: string, tone?: T['tone']) => useToasts.getState().push(text, tone);

export function ToastHost() {
  const list = useToasts((s) => s.list);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast--${t.tone}`}>
          <Icon name={t.tone === 'err' ? 'info' : t.tone === 'info' ? 'snowflake' : 'check'} size={18} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
