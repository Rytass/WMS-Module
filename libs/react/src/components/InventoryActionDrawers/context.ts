import { createContext } from 'react';
import { InventoryActions } from '../inventoryActions/utils';

export interface InventoryActionDrawersEvents {
  /** Called once an action's mutation succeeds, after the lib resets its state. */
  onSuccess?: (action: InventoryActions) => void;
}

/**
 * Carries `InventoryActionDrawers`' event props down to the per-action submit
 * hooks without threading them through every drawer component.
 */
export const InventoryActionDrawersEventsContext =
  createContext<InventoryActionDrawersEvents>({});
