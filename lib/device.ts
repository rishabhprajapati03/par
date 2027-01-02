// iPhones and iPads. An iPad says it is a Mac, and no Mac has a touch screen.
export const onApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
