// AR only when the phone can hold it, else the flat flow; an unknown reading fails. Limits await on-phone measurement (#13).
export type Thermal = 'nominal' | 'fair' | 'serious' | 'critical';
export type DeviceReading = {
  frameMs: number; battery: number; charging: boolean; thermal: Thermal;
  arSupported?: boolean; cameraGranted?: boolean;
};

const checks: readonly { fails: (d: DeviceReading) => boolean; reason: string }[] = [
  { fails: (d) => d.cameraGranted === false, reason: 'Camera is off' },
  { fails: (d) => d.arSupported === false, reason: 'AR is not supported on this phone' },
  { fails: (d) => !(d.frameMs <= 50), reason: 'The camera is running slow' },
  { fails: (d) => !d.charging && !(d.battery >= 0.2), reason: 'The battery is low' },
  { fails: (d) => d.thermal !== 'nominal' && d.thermal !== 'fair', reason: 'The phone is hot' },
];
export function gate(device: DeviceReading): { mode: 'ar' | 'fallback'; reasons: string[] } {
  const reasons = checks.filter((c) => c.fails(device)).map((c) => c.reason);
  return { mode: reasons.length ? 'fallback' : 'ar', reasons };
}
