/* It is the list of menu items. Items marked soon are for 
later features and are shown but can't be clicked. */


export interface NavItem {
    label: string; // text shown in the menu
    href: string; // page address the link opens
    /** Items for later milestones are shown but not clickable yet. */
    soon?: boolean;
}

// The menu, in the order it is shown. To add a new dashboard page later, add one line here.
export const NAV_ITEMS: NavItem[] = [
    { label: 'Overview', href: '/dashboard' },
    { label: 'Reviews', href: '/dashboard/reviews' },
    { label: 'Requests', href: '/dashboard/requests' },
    { label: 'Customers', href: '/dashboard/customers' },
    { label: 'Disputes', href: '/dashboard/disputes', soon: true },
    { label: 'Analytics', href: '/dashboard/analytics', soon: true },
    { label: 'Settings', href: '/dashboard/settings' },
];