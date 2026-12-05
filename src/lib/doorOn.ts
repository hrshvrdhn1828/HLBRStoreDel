/** Keep in step with the storefront's ORDER_ISSUES: without it the customer would have nowhere to report. Server-only. */
export const doorOn = () => process.env.ORDER_ISSUES?.trim() === 'on';
