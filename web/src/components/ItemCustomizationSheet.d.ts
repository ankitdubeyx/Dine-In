import type { CartItem, MenuItem } from '@/lib/types';
interface ItemCustomizationSheetProps {
    item: MenuItem;
    initialSelection?: CartItem;
    onClose: () => void;
    onSave: (cartItem: CartItem) => void;
}
export declare function ItemCustomizationSheet({ item, initialSelection, onClose, onSave, }: ItemCustomizationSheetProps): import("react").JSX.Element;
export {};
