/**
 * Formats a time in seconds as `mm:ss.xx`, the time format of LRC lyrics.
 *
 * @example
 *   formatLrcTime(72.05); // '01:12.05'
 */
const formatLrcTime = (seconds: number) => {
  // round once, so that no part has to deal with the inexact fraction of a float
  const hundredths = seconds > 0 ? Math.round(seconds * 100) : 0;
  const pad = (value: number) => value.toString().padStart(2, '0');

  return `${pad(Math.floor(hundredths / 6000))}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
};

export default formatLrcTime;
