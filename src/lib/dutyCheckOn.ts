/**
 * Whether delivery executives must switch themselves on (HLBRStoreDel's Availability page) to get orders. Its own
 * switch (`DUTY_CHECK=on`, the same in HLBRStoreCoord and HLBRStoreDel), so it can be turned on only after the delivery
 * app's role may write `onDutySince`: until then everyone counts as available, as before. Server-only.
 */
export const dutyCheckOn = () => process.env.DUTY_CHECK?.trim() === 'on';
