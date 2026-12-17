import { Dispatch, SetStateAction, useEffect, useMemo } from 'react';
import { FilterValues } from '../../components/pages/inventory-list/typing';
import { InventoryActions } from '../inventoryActions/utils';
import { useInventoryActions } from '../inventoryActions/useInventoryActions';
import { useLazyQueryInventoryList } from '../inventoryActions/useApi';
import CreateTransferInventory from './CreateTransferInventory';
import HoldInventory from './HoldInventory';
import ReleaseInventoryHold from './ReleaseInventoryHold';
import AllocateInventory from './AllocateInventory';
import DeallocateInventory from './DeallocateInventory';
import ShipInventory from './ShipInventory';
import SplitBatch from './SplitBatch';
import MergeBatch from './MergeBatch';
import ReclassifyInventory from './ReclassifyInventory';
import TransferToVendor from './TransferToVendor';
import ReturnFromVendor from './ReturnFromVendor';
import DeliverToCustomer from './DeliverToCustomer';
import ReturnFromCustomer from './ReturnFromCustomer';
import QualityInspection from './QualityInspection';
import ScrapInventory from './ScrapInventory';
import { InventoryActionDrawersEventsContext } from './context';

export interface InventoryActionDrawersProps {
  open: boolean;
  /** Also called when the drawer opens with no target stocks, or after an action succeeds. */
  onClose: VoidFunction;
  /**
   * Called after an action's mutation succeeds. The lib already refetches its
   * own stock queries; use this to refetch a host-owned list.
   */
  onSuccess?: (action: InventoryActions) => void;
  /** Only used by the ShipInventory drawer (it narrows the inventory list filter). */
  setCurrentFilter?: Dispatch<SetStateAction<FilterValues | undefined>>;
}

const InventoryActionDrawers: FC<InventoryActionDrawersProps> = ({
  onClose,
  open,
  onSuccess,
  setCurrentFilter,
}) => {
  const {
    fetchInventoryList,
    data,
    loading: queryInventoryListLoading,
  } = useLazyQueryInventoryList();
  const { targetInventoryIds, targetAction, resetAll, isActionEnabled } =
    useInventoryActions();

  useEffect(() => {
    if (open) {
      if (targetInventoryIds.length > 0) {
        fetchInventoryList({
          variables: {
            ids: targetInventoryIds,
          },
        });
      } else {
        onClose();
        resetAll();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchInventoryList, open, targetInventoryIds, resetAll]);

  const inventoryList = useMemo(
    () => data?.aggregatedStocks.items ?? [],
    [data?.aggregatedStocks.items],
  );

  const baseProps = useMemo(
    () => ({
      inventoryList,
      queryInventoryListLoading,
      onClose,
      open,
    }),
    [inventoryList, onClose, open, queryInventoryListLoading],
  );

  const events = useMemo(() => ({ onSuccess }), [onSuccess]);

  // A disabled action must not mount its drawer even if `targetAction` somehow
  // holds one (deep link, leftover state, a consumer setting it directly).
  if (targetAction && !isActionEnabled(targetAction.id)) {
    return null;
  }

  return (
    <InventoryActionDrawersEventsContext.Provider value={events}>
      {renderDrawer()}
    </InventoryActionDrawersEventsContext.Provider>
  );

  function renderDrawer() {
    switch (targetAction?.id) {
      case InventoryActions.CreateTransferInventory:
        return <CreateTransferInventory {...baseProps} />;

      case InventoryActions.HoldInventory:
        return <HoldInventory {...baseProps} />;

      case InventoryActions.ReleaseInventoryHold:
        return <ReleaseInventoryHold {...baseProps} />;

      case InventoryActions.AllocateInventory:
        return <AllocateInventory {...baseProps} />;

      case InventoryActions.DeallocateInventory:
        return <DeallocateInventory {...baseProps} />;

      case InventoryActions.ShipInventory:
        return (
          <ShipInventory {...baseProps} setCurrentFilter={setCurrentFilter} />
        );

      case InventoryActions.SplitBatch:
        return <SplitBatch {...baseProps} />;

      case InventoryActions.MergeBatch:
        return <MergeBatch {...baseProps} />;

      case InventoryActions.ReclassifyInventory:
        return <ReclassifyInventory {...baseProps} />;

      case InventoryActions.TransferToVendor:
        return <TransferToVendor {...baseProps} />;

      case InventoryActions.ReturnFromVendor:
        return <ReturnFromVendor {...baseProps} />;

      case InventoryActions.DeliverToCustomer:
        return <DeliverToCustomer {...baseProps} />;

      case InventoryActions.ReturnFromCustomer:
        return <ReturnFromCustomer {...baseProps} />;

      case InventoryActions.QualityInspection:
        return <QualityInspection {...baseProps} />;

      case InventoryActions.ScrapInventory:
        return <ScrapInventory {...baseProps} />;

      default:
        return null;
    }
  }
};

export default InventoryActionDrawers;
