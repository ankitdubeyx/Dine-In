import type { StaffProfile } from '@/lib/types';
interface StaffHeaderProps {
    activeRoute: 'tables' | 'orders' | 'admin-tables' | 'admin-reports';
    staff: StaffProfile | null;
    isOpen?: boolean;
    acceptingOrders?: boolean;
    onToggleOpen?: () => void;
    onToggleAccepting?: () => void;
    soundEnabled?: boolean;
    onToggleSound?: () => void;
}
export declare function StaffHeader({ activeRoute, staff, isOpen, acceptingOrders, onToggleOpen, onToggleAccepting, soundEnabled, onToggleSound, }: StaffHeaderProps): import("react").JSX.Element;
export {};
