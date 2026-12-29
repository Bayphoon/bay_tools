export interface DeviceRow { serial: string; model: string; state: string }
export interface DeviceTarget { serial: string; appIdentifier: string }
export interface DeviceInfo extends DeviceTarget { productName: string; luaReady: boolean }
export interface LuaPushResult { pushed: string[]; messages: string[] }
export interface CalendarInput { project: string; reviewId: string; version: number }
export interface CalendarCheck {
  files: string[]
  items: { id: string; text: string }[]
  // Refuse to push if a local module changed since the user reviewed the list.
  digest: string
  existing: number
}
export interface CalendarResult extends LuaPushResult {
  attached: string[]
  missing: string[]
  frames: number
}
export interface AndroidOperations {
  devices: { input: Record<string, never>; output: { devices: DeviceRow[] } }
  connect: { input: { serial: string }; output: DeviceInfo }
  execute: { input: DeviceTarget & { code: string }; output: { result: string } }
  changes: { input: { project: string }; output: { files: string[] } }
  push: { input: DeviceTarget & { project: string; files: string[] }; output: LuaPushResult }
  preflight: { input: CalendarInput; output: CalendarCheck }
  capture: { input: DeviceTarget & CalendarInput & { digest: string }; output: CalendarResult }
}
