export const PROTOCOL_VERSION = 1 as const

export type MessageType = 'sync_step_1' | 'sync_step_2' | 'update' | 'snapshot'

export interface Envelope {
  protocolVersion: typeof PROTOCOL_VERSION
  type: MessageType
  roomId: string
  seq?: number
  payload: string
}

export interface WelcomeMessage {
  type: 'welcome'
  seq: number
  needsSnapshot: boolean
}

export interface AckMessage {
  type: 'ack'
  seq: number
}

export interface ServerError {
  type: 'error'
  code: string
  message: string
}

export type ServerMessage = Envelope | WelcomeMessage | AckMessage | ServerError

export function serializeEnvelope(env: Envelope): string {
  return JSON.stringify(env)
}

export function parseServerMessage(raw: string): ServerMessage {
  return JSON.parse(raw) as ServerMessage
}
