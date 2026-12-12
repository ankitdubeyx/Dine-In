interface CustomerHeaderProps {
    slug: string;
    qrToken: string;
    title: string;
    subtitle?: string;
    activeTab?: 'menu' | 'orders' | 'bill' | 'review';
    backHref?: string;
}
export declare function CustomerHeader({ slug, qrToken, title, subtitle, activeTab, backHref, }: CustomerHeaderProps): import("react").JSX.Element;
export {};
