// Compact character card (deck slots, collection grid): portrait, Spirit droplet
// top-right, name plate. Gold rim when selected.
import type { RosterEntry } from '../../game/characterConfig';
import { CLASS_STATS } from '../../sim/config';
import { Portrait } from './Portrait';
import { SpiritDrop } from './kit';
import type { ReactNode, HTMLAttributes } from 'react';

export function CharacterTile({ entry, selected, dim, nameless, size = 'md', children, ...rest }: { entry: RosterEntry; selected?: boolean; dim?: boolean; nameless?: boolean; size?: 'sm' | 'md'; children?: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const cost = CLASS_STATS[entry.config.combatClass].cost;
  return (
    <div className={`tile tile--${size} ${selected ? 'is-selected' : ''} ${dim ? 'is-dim' : ''}`} {...rest}>
      <Portrait entry={entry} breakout />
      <SpiritDrop cost={cost} size="sm" />
      {!nameless && <span className="tile__name">{entry.config.name}</span>}
      {children}
    </div>
  );
}
