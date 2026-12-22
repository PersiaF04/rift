export type ToastTone = 'info' | 'error';

export type ToastView = {
  badge: 'Notice' | 'Alert';
  liveRegion: 'polite' | 'assertive';
  role: 'text' | 'alert';
  borderWeight: 'thin' | 'thick';
  announcement: string;
};

// Error toasts escalate border weight, spoken badge and live-region politeness,
// so urgency never rests on colour alone.
export function describeToast(message: string, tone: ToastTone = 'info'): ToastView {
  const error = tone === 'error';
  const badge = error ? 'Alert' : 'Notice';
  return {
    badge,
    liveRegion: error ? 'assertive' : 'polite',
    role: error ? 'alert' : 'text',
    borderWeight: error ? 'thick' : 'thin',
    announcement: `${badge}. ${message}`,
  };
}
