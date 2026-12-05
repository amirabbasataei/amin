/** Hands the browser over to the payment gateway. Its own module so tests can watch where it would go. */
export const leaveFor = (url: string): void => window.location.assign(url);
