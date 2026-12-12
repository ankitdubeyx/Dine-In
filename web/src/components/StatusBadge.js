"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderStatusBadge = OrderStatusBadge;
const STATUS_STYLES = {
    placed: { bg: 'bg-[#FEF3C7]', text: 'text-[#D97706]', label: 'Placed' },
    accepted: { bg: 'bg-[#E0E7FF]', text: 'text-[#4338CA]', label: 'Accepted' },
    preparing: { bg: 'bg-[#FFEDD5]', text: 'text-[#D9531E]', label: 'Preparing' },
    served: { bg: 'bg-[#DCFCE7]', text: 'text-[#15803D]', label: 'Served' },
    rejected: { bg: 'bg-error-container', text: 'text-error', label: 'Rejected' },
    cancelled: {
        bg: 'bg-surface-container-highest',
        text: 'text-on-surface-variant',
        label: 'Cancelled',
    },
};
function OrderStatusBadge({ status }) {
    const style = STATUS_STYLES[status];
    return (<span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold tracking-wide ${style.bg} ${style.text}`}>
      {style.label}
    </span>);
}
//# sourceMappingURL=StatusBadge.js.map